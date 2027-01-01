//! Sessions app: tracks Claude Code, Codex and Gemini CLI sessions.
//!
//! - **Claude Code** reports through hooks. Duri installs hook entries into
//!   `~/.claude/settings.json` that POST the hook payload to a local endpoint
//!   (`127.0.0.1:47321/duri/claude-hook`) with curl. Existing hooks are kept.
//! - **Codex** writes rollout files to `~/.codex/sessions/YYYY/MM/DD/*.jsonl`;
//!   a watcher tails the recent ones.
//! - **Gemini CLI** reports through hooks in `~/.gemini/settings.json`, like
//!   Claude Code.
//!
//! - **Permission prompts** (optional): a `PermissionRequest` hook POSTs to
//!   `/duri/claude-permission` and waits. The island shows Allow / Deny; the
//!   answer goes back as the hook's JSON output. With no answer, a hidden
//!   island, or "Answer in Terminal", the hook prints nothing and Claude Code
//!   asks in the terminal as usual. Paired phones get the same prompts, with
//!   everything the tool was given ([`ask`]), as the topic [`PROMPTS`].
//!   Codex has the same hook (`~/.codex/hooks.json`, `/duri/codex-permission`),
//!   but asks in the terminal only after it. Gemini CLI takes no answer from a
//!   hook, so phones only show what it asks.
//!
//! The state logic lives in [`Book`] as plain functions so it can be tested
//! without either tool installed.

use super::ask::{self, Ask};
use crate::time::now_ms;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

pub const PORT: u16 = 47321;
/// Every Duri hook command contains this, which is how Duri recognises its
/// own entries.
const HOOK_PREFIX: &str = "127.0.0.1:47321/duri/";
const HOOK_PATH: &str = "/duri/claude-hook";
const PERMISSION_PATH: &str = "/duri/claude-permission";
const CODEX_PERMISSION_PATH: &str = "/duri/codex-permission";
const GEMINI_PATH: &str = "/duri/gemini-hook";
/// How long a permission prompt waits for an answer in the island before
/// Claude Code falls back to asking in the terminal.
const PERMISSION_WAIT_MS: i64 = 120_000;
/// Shorter: Codex shows nothing in the terminal until the hook is over.
const CODEX_WAIT_MS: i64 = 60_000;
/// The prompts waiting for an answer, for paired phones (on demand).
pub const PROMPTS: &str = "agent.prompts";
/// The island's list, for the phone's Coding Agents widget (since 2.3).
pub const SESSIONS: &str = "agent.sessions";
pub const EVENT: &str = "sessions://changed";
/// Claude's alone, for Duri Mobile before 2.2.2: it calls every prompt
/// Claude's and has an Allow for each.
pub const CLAUDE_PROMPTS: &str = "claude.prompts";
/// A phone is connected and would show any prompt, or Claude's.
static PHONE: AtomicBool = AtomicBool::new(false);
static CLAUDE_PHONE: AtomicBool = AtomicBool::new(false);
/// Settings › Apps › Codex.
static FOLLOW_CODEX: AtomicBool = AtomicBool::new(true);
const LIST_PATH: &str = "/duri/sessions";
const MAX_BODY: usize = 1 << 20;
/// Sessions with no news for this long are dropped.
const STALE_MS: i64 = 3 * 60 * 60 * 1000;
/// "Working" with no news for this long means the tool died or was closed.
const WORKING_TIMEOUT_MS: i64 = 15 * 60 * 1000;
/// Only Codex files touched this recently are read.
const CODEX_RECENT_MS: i64 = 6 * 60 * 60 * 1000;

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Agent {
    Claude,
    Codex,
    Gemini,
}

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    /// Open, nothing asked yet.
    Idle,
    Working,
    /// Needs the person: a permission prompt or an approval.
    Waiting,
    /// Finished its turn.
    Done,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub agent: Agent,
    pub project: String,
    pub cwd: String,
    pub status: Status,
    pub detail: Option<String>,
    /// The last thing the person asked (Claude prompt / Codex message).
    pub prompt: Option<String>,
    pub started_at: i64,
    pub updated_at: i64,
    /// When `status` last changed.
    pub status_since: i64,
    /// Permission prompts waiting for an answer, the oldest first (subagents
    /// can ask at the same time). The island gets the first it can answer, as
    /// `permission`.
    #[serde(rename = "permission", serialize_with = "first")]
    pub permissions: Vec<Permission>,
}

fn first<S: serde::Serializer>(v: &[Permission], s: S) -> Result<S::Ok, S::Error> {
    v.iter().find(|p| p.answerable).serialize(s)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Permission {
    pub id: String,
    /// "Bash · npm test"
    pub detail: String,
    pub asked_at: i64,
    /// Whether an answer from here reaches the tool (not Gemini CLI).
    #[serde(skip)]
    answerable: bool,
    /// All of it, for the phone; the island shows `detail`.
    #[serde(skip)]
    pub ask: Ask,
    /// The subagent that asks; `None` for the main conversation.
    #[serde(skip)]
    agent: Option<String>,
    #[serde(skip)]
    input: Value,
}

/// A permission prompt as phones get it. Mirrors `AgentPrompt` in packages/protocol.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Prompt {
    id: String,
    agent: Agent,
    answerable: bool,
    project: String,
    asked_at: i64,
    #[serde(flatten)]
    ask: Ask,
}

/// How the person answered a permission prompt from the island.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    Allow,
    Deny,
    /// Leave it to Claude Code's own prompt in the terminal.
    Terminal,
    /// The hook hung up: it was refused in the terminal, or Claude Code closed.
    Gone,
}

/// The hook's output for an answer; `None` prints nothing (terminal prompt).
/// `input` is given back with an Allow for the tools that need it.
pub fn permission_output(answer: Answer, input: Option<&Value>) -> Option<String> {
    let decision = match (answer, input) {
        (Answer::Allow, Some(input)) => json!({ "behavior": "allow", "updatedInput": input }),
        (Answer::Allow, None) => json!({ "behavior": "allow" }),
        (Answer::Deny, _) => json!({ "behavior": "deny", "message": "Denied from Duri." }),
        (Answer::Terminal | Answer::Gone, _) => return None,
    };
    Some(json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } }).to_string())
}

#[derive(Default)]
pub struct Book {
    sessions: HashMap<String, Session>,
}

pub fn project_name(cwd: &str) -> String {
    cwd.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(cwd)
        .to_string()
}

fn snippet(text: &str, max: usize) -> String {
    let line = text.lines().find(|l| !l.trim().is_empty()).unwrap_or("").trim();
    if line.chars().count() <= max {
        line.to_string()
    } else {
        format!("{}…", line.chars().take(max - 1).collect::<String>().trim_end())
    }
}

/// "Edit · main.rs", "Bash · cargo test".
fn describe_tool(name: &str, input: &Value) -> String {
    let arg = ["file_path", "path", "command", "pattern", "url", "description"]
        .iter()
        .find_map(|k| input.get(*k).and_then(Value::as_str))
        .map(|a| if a.contains(['/', '\\']) && !a.contains(' ') { project_name(a) } else { snippet(a, 48) });
    match arg {
        Some(a) if !a.is_empty() => format!("{name} · {a}"),
        _ => name.to_string(),
    }
}

impl Book {
    fn upsert(&mut self, id: &str, agent: Agent, cwd: &str, at: i64) -> &mut Session {
        let s = self.sessions.entry(id.to_string()).or_insert_with(|| Session {
            id: id.to_string(),
            agent,
            project: project_name(cwd),
            cwd: cwd.to_string(),
            status: Status::Idle,
            detail: None,
            prompt: None,
            started_at: at,
            updated_at: at,
            status_since: at,
            permissions: Vec::new(),
        });
        if !cwd.is_empty() && s.cwd != cwd {
            s.cwd = cwd.to_string();
            s.project = project_name(cwd);
        }
        s
    }

    fn set(s: &mut Session, status: Status, detail: Option<String>, at: i64) {
        if s.status != status {
            s.status_since = at;
        }
        s.status = status;
        s.detail = detail;
        s.updated_at = at;
    }

    fn set_unless_asked(s: &mut Session, status: Status, detail: Option<String>, at: i64) {
        if s.permissions.is_empty() {
            Self::set(s, status, detail, at);
        }
    }

    /// While prompts wait, the session needs the person, about the first one.
    /// `new` when there is something new to look at.
    fn keep_waiting(s: &mut Session, new: bool, at: i64) {
        let Some(p) = s.permissions.first() else { return };
        let detail = p.detail.clone();
        let since = if new { at } else { s.status_since };
        Self::set(s, Status::Waiting, Some(detail), at);
        s.status_since = since;
    }

    /// Applies one hook payload of Claude Code or Gemini CLI, whose events are
    /// alike under other names. Returns whether anything changed.
    pub fn apply_hook(&mut self, tool: Agent, ev: &Value, at: i64) -> bool {
        let Some(id) = ev.get("session_id").and_then(Value::as_str) else { return false };
        let event = ev.get("hook_event_name").and_then(Value::as_str).unwrap_or("");
        if event == "SessionEnd" {
            return self.sessions.remove(id).is_some();
        }
        let cwd = ev.get("cwd").and_then(Value::as_str).unwrap_or("");
        let s = self.upsert(id, tool, cwd, at);
        // A prompt answered in the terminal goes when its own tool finishes or
        // its agent's turn is over: the main turn can stop while subagents
        // still ask. PermissionRequest has no tool_use_id, so tools are told
        // apart by what they were given. One refused in the terminal goes
        // when its hook hangs up (`Answer::Gone`).
        let agent = ev.get("agent_id").and_then(Value::as_str);
        let shown = s.permissions.first().map(|p| p.id.clone());
        match event {
            "PostToolUse" => {
                let tool = ev.get("tool_name").and_then(Value::as_str).unwrap_or("Tool");
                let input = ev.get("tool_input").unwrap_or(&Value::Null);
                if let Some(i) = s
                    .permissions
                    .iter()
                    .position(|p| p.agent.as_deref() == agent && p.ask.tool == tool && p.input == *input)
                {
                    s.permissions.remove(i);
                }
            }
            // Gemini CLI asks about one tool at a time.
            "BeforeTool" | "BeforeAgent" | "AfterAgent" => s.permissions.clear(),
            "SessionStart" | "UserPromptSubmit" | "Stop" => s.permissions.retain(|p| p.agent.as_deref() != agent),
            _ => {}
        }
        let since = s.status_since;
        let keep = (s.status, s.detail.clone());
        let (status, detail) = match event {
            "SessionStart" => (Status::Idle, None),
            "UserPromptSubmit" | "BeforeAgent" => {
                // Machine-injected turns (e.g. "<task-notification>…") aren't worth showing.
                let prompt = ev.get("prompt").and_then(Value::as_str).filter(|p| !p.trim_start().starts_with('<'));
                if let Some(p) = prompt {
                    s.prompt = Some(snippet(p, 120));
                }
                (Status::Working, None)
            }
            "PreToolUse" | "BeforeTool" => (
                Status::Working,
                ev.get("tool_name")
                    .and_then(Value::as_str)
                    .map(|t| describe_tool(t, ev.get("tool_input").unwrap_or(&Value::Null))),
            ),
            "PostToolUse" if s.status == Status::Waiting => (Status::Working, s.detail.clone()),
            "Notification" => {
                let msg = ev.get("message").and_then(Value::as_str).unwrap_or("");
                let kind = ev.get("notification_type").and_then(Value::as_str).unwrap_or("");
                let idle = kind == "idle_prompt" || msg.to_lowercase().contains("waiting for your input");
                if idle {
                    // Just a reminder that the turn is over.
                    (if keep.0 == Status::Working { Status::Done } else { keep.0 }, keep.1)
                } else {
                    (Status::Waiting, Some(snippet(msg, 80)).filter(|m| !m.is_empty()))
                }
            }
            "Stop" | "AfterAgent" => (Status::Done, keep.1),
            _ => keep,
        };
        Self::set(s, status, detail, at);
        if let Some(p) = s.permissions.first() {
            let new = shown.as_ref() != Some(&p.id);
            s.status_since = since;
            Self::keep_waiting(s, new, at);
        }
        true
    }

    /// Applies one line of a Codex rollout file. `key` identifies the file.
    pub fn apply_codex(&mut self, key: &str, line: &Value, at: i64) -> bool {
        let payload = line.get("payload").unwrap_or(&Value::Null);
        let kind = payload.get("type").and_then(Value::as_str).unwrap_or("");
        let id = format!("codex:{key}");
        // What was "user_message" in older versions.
        let typed = payload.pointer("/item/type").and_then(Value::as_str) == Some("UserMessage");
        let kind = if kind == "item_completed" && typed { "user_message" } else { kind };
        match line.get("type").and_then(Value::as_str).unwrap_or("") {
            "session_meta" => {
                let cwd = payload.get("cwd").and_then(Value::as_str).unwrap_or("");
                self.upsert(&id, Agent::Codex, cwd, at).updated_at = at;
                true
            }
            "event_msg" => {
                let s = self.upsert(&id, Agent::Codex, "", at);
                if matches!(kind, "user_message" | "task_complete" | "turn_aborted") {
                    s.permissions.clear();
                }
                let (status, detail) = match kind {
                    "task_started" => (Status::Working, s.detail.clone()),
                    "user_message" => {
                        if let Some(m) = payload.get("message").or_else(|| payload.pointer("/item/content/0/text")).and_then(Value::as_str) {
                            s.prompt = Some(snippet(m, 120));
                        }
                        (Status::Working, None)
                    }
                    "exec_command_begin" => (
                        Status::Working,
                        payload
                            .get("command")
                            .map(|c| match c {
                                Value::Array(parts) => parts.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" "),
                                other => other.as_str().unwrap_or("").to_string(),
                            })
                            .map(|c| format!("shell · {}", snippet(&c, 48))),
                    ),
                    k if k.ends_with("approval_request") => (Status::Waiting, None),
                    "task_complete" | "turn_aborted" => (Status::Done, s.detail.clone()),
                    _ => return false,
                };
                Self::set_unless_asked(s, status, detail, at);
                true
            }
            "response_item" if kind == "function_call" => {
                let s = self.upsert(&id, Agent::Codex, "", at);
                let name = payload.get("name").and_then(Value::as_str).unwrap_or("");
                let args = payload.get("arguments").and_then(Value::as_str).and_then(|a| serde_json::from_str::<Value>(a).ok());
                let detail = match args.as_ref().and_then(|a| a.get("cmd")).and_then(Value::as_str) {
                    Some(cmd) => format!("shell · {}", snippet(cmd, 48)),
                    None => name.to_string(),
                };
                Self::set_unless_asked(s, Status::Working, Some(detail).filter(|d| !d.is_empty()), at);
                true
            }
            _ => false,
        }
    }

    /// A `PermissionRequest` hook is waiting for an answer under `perm_id`, or
    /// Gemini CLI says it asks in the terminal (`Notification`).
    pub fn request_permission(&mut self, tool: Agent, ev: &Value, perm_id: &str, at: i64) -> bool {
        let Some(id) = ev.get("session_id").and_then(Value::as_str) else { return false };
        let id = if tool == Agent::Codex { format!("codex:{id}") } else { id.to_string() };
        let cwd = ev.get("cwd").and_then(Value::as_str).unwrap_or("");
        let input = ev.get("tool_input").unwrap_or(&Value::Null);
        let ask = match tool {
            Agent::Gemini => ask::of_gemini(ev.get("details").unwrap_or(&Value::Null)),
            _ => ask::of(ev.get("tool_name").and_then(Value::as_str).unwrap_or("Tool"), input),
        };
        let detail = match &ask.file {
            Some(file) => format!("{} · {}", ask.tool, project_name(file)),
            None if tool == Agent::Gemini => describe_tool(&ask.tool, &json!({ "command": ask.body })),
            None => describe_tool(&ask.tool, input),
        };
        let s = self.upsert(&id, tool, cwd, at);
        s.permissions.push(Permission {
            id: perm_id.to_string(),
            detail,
            asked_at: at,
            answerable: tool != Agent::Gemini,
            ask,
            agent: ev.get("agent_id").and_then(Value::as_str).map(str::to_string),
            input: input.clone(),
        });
        Self::keep_waiting(s, true, at);
        true
    }

    /// Prompts waiting for an answer, the oldest first.
    pub fn prompts(&self) -> Vec<Prompt> {
        let mut v: Vec<Prompt> = self
            .sessions
            .values()
            .flat_map(|s| s.permissions.iter().map(move |p| (s, p)))
            .map(|(s, p)| Prompt { id: p.id.clone(), agent: s.agent, answerable: p.answerable, project: s.project.clone(), asked_at: p.asked_at, ask: p.ask.clone() })
            .collect();
        v.sort_by(|a, b| a.asked_at.cmp(&b.asked_at).then_with(|| a.id.cmp(&b.id)));
        v
    }

    /// Clears the prompt `perm_id` after it was answered. Returns whether it was found.
    pub fn resolve_permission(&mut self, perm_id: &str, answer: Answer, at: i64) -> bool {
        let Some(s) = self.sessions.values_mut().find(|s| s.permissions.iter().any(|p| p.id == perm_id))
        else {
            return false;
        };
        let shown = s.permissions[0].id == perm_id;
        s.permissions.retain(|p| p.id != perm_id);
        if !s.permissions.is_empty() {
            Self::keep_waiting(s, shown, at);
        } else {
            match answer {
                // Claude carries on (with the tool, or with the refusal).
                Answer::Allow | Answer::Deny => {
                    let detail = s.detail.clone();
                    Self::set(s, Status::Working, detail, at);
                }
                // Refusing in the terminal ends the turn without a Stop.
                Answer::Gone => Self::set(s, Status::Idle, None, at),
                Answer::Terminal => {}
            }
        }
        true
    }

    /// Takes down what Gemini CLI asked a while ago: no hook tells when it was
    /// refused in the terminal.
    pub fn expire_notices(&mut self, now: i64) -> bool {
        let mut changed = false;
        for s in self.sessions.values_mut() {
            let n = s.permissions.len();
            s.permissions.retain(|p| p.answerable || now - p.asked_at <= PERMISSION_WAIT_MS);
            changed |= s.permissions.len() != n;
        }
        changed
    }

    pub fn forget(&mut self, agent: Agent) -> bool {
        let n = self.sessions.len();
        self.sessions.retain(|_, s| s.agent != agent);
        self.sessions.len() != n
    }

    pub fn dismiss(&mut self, id: &str) -> bool {
        self.sessions.remove(id).is_some()
    }

    /// Drops stale sessions and un-sticks "working" ones that went silent.
    pub fn prune(&mut self, now: i64) -> bool {
        let before = self.sessions.len();
        self.sessions.retain(|_, s| now - s.updated_at < STALE_MS);
        let mut changed = before != self.sessions.len();
        for s in self.sessions.values_mut() {
            if s.status == Status::Working && now - s.updated_at > WORKING_TIMEOUT_MS {
                s.status = Status::Idle;
                s.status_since = now;
                changed = true;
            }
        }
        changed
    }

    /// Needs-you first, then working, done, idle; newest first within each.
    pub fn list(&self) -> Vec<Session> {
        let rank = |s: Status| match s {
            Status::Waiting => 0,
            Status::Working => 1,
            Status::Done => 2,
            Status::Idle => 3,
        };
        let mut v: Vec<Session> = self.sessions.values().cloned().collect();
        v.sort_by(|a, b| rank(a.status).cmp(&rank(b.status)).then(b.updated_at.cmp(&a.updated_at)));
        v
    }
}

// ---------------------------------------------------------------------------
// Claude Code hook installation (pure JSON edits, tested below)

/// Events Duri listens to, with the matcher each needs.
const HOOK_EVENTS: &[(&str, Option<&str>)] = &[
    ("SessionStart", None),
    ("UserPromptSubmit", None),
    ("PreToolUse", Some("*")),
    ("PostToolUse", Some("*")),
    ("Notification", None),
    ("Stop", None),
    ("SessionEnd", None),
];

/// Gemini CLI's. No AfterTool: it waits for every hook, and each one starts a
/// PowerShell.
const GEMINI_EVENTS: &[(&str, Option<&str>)] = &[
    ("SessionStart", None),
    ("BeforeAgent", None),
    ("BeforeTool", Some("*")),
    ("Notification", None),
    ("AfterAgent", None),
    ("SessionEnd", None),
];

/// Gemini CLI runs hooks in PowerShell, where `curl` is something else and `@`
/// needs quotes.
fn gemini_command() -> String {
    format!(
        "curl.exe -s -m 2 -X POST -H 'Content-Type: application/json' --data-binary '@-' http://127.0.0.1:{PORT}{GEMINI_PATH}; exit 0"
    )
}

/// Codex runs hooks in the person's shell, PowerShell or cmd: this works in
/// both. Printing nothing makes it ask in the terminal.
fn codex_command() -> String {
    let wait = CODEX_WAIT_MS / 1000 + 5;
    format!(
        "cmd /c \"curl -s -m {wait} -X POST -H Content-Type:application/json --data-binary @- http://127.0.0.1:{PORT}{CODEX_PERMISSION_PATH} || exit 0\""
    )
}

pub fn hook_command() -> String {
    // The endpoint answers 204 with no body, so nothing reaches Claude's
    // context; `|| true` keeps Claude quiet when Duri isn't running.
    format!(
        "curl -s -m 2 -X POST -H \"Content-Type: application/json\" --data-binary @- http://127.0.0.1:{PORT}{HOOK_PATH} || true"
    )
}

/// The optional hook that lets the island answer permission prompts. Curl
/// waits a little longer than Duri does, and Claude a little longer than curl.
pub fn permission_hook_command() -> String {
    let wait = PERMISSION_WAIT_MS / 1000 + 5;
    format!(
        "curl -s -m {wait} -X POST -H \"Content-Type: application/json\" --data-binary @- http://127.0.0.1:{PORT}{PERMISSION_PATH} || true"
    )
}

fn is_ours(hook: &Value) -> bool {
    hook.get("command").and_then(Value::as_str).is_some_and(|c| c.contains(HOOK_PREFIX))
}

fn is_permission_hook(hook: &Value) -> bool {
    hook.get("command").and_then(Value::as_str).is_some_and(|c| c.contains(PERMISSION_PATH))
}

/// Whether the permission hook is installed in Claude Code's settings.
pub fn permission_hook_installed(settings: &Value) -> bool {
    settings.pointer("/hooks/PermissionRequest").and_then(Value::as_array).is_some_and(|groups| {
        groups
            .iter()
            .any(|g| g.get("hooks").and_then(Value::as_array).is_some_and(|h| h.iter().any(is_permission_hook)))
    })
}

/// Adds or removes the permission hook, leaving every other hook alone.
pub fn set_permission_hook(settings: &mut Value, on: bool) -> Result<(), String> {
    let root = settings.as_object_mut().ok_or("~/.claude/settings.json is not a JSON object")?;
    let hooks = root.entry("hooks").or_insert_with(|| json!({}));
    let hooks = hooks.as_object_mut().ok_or("\"hooks\" is not an object")?;
    if let Some(groups) = hooks.get_mut("PermissionRequest").and_then(Value::as_array_mut) {
        groups.retain_mut(|g| {
            let Some(list) = g.get_mut("hooks").and_then(Value::as_array_mut) else { return true };
            let n = list.len();
            list.retain(|h| !is_permission_hook(h));
            !(list.is_empty() && n > 0)
        });
        if groups.is_empty() {
            hooks.remove("PermissionRequest");
        }
    }
    if on {
        let timeout = PERMISSION_WAIT_MS / 1000 + 10;
        let group = json!({
            "matcher": "*",
            "hooks": [{ "type": "command", "command": permission_hook_command(), "timeout": timeout }]
        });
        let list = hooks.entry("PermissionRequest").or_insert_with(|| json!([]));
        list.as_array_mut().ok_or("hooks.PermissionRequest is not an array")?.push(group);
    }
    Ok(())
}

fn hooks_installed(settings: &Value, events: &[(&str, Option<&str>)]) -> bool {
    events.iter().all(|(event, _)| {
        settings
            .pointer(&format!("/hooks/{event}"))
            .and_then(Value::as_array)
            .is_some_and(|groups| {
                groups.iter().any(|g| {
                    g.get("hooks").and_then(Value::as_array).is_some_and(|h| h.iter().any(is_ours))
                })
            })
    })
}

/// Removes every Duri hook, leaving the person's own hooks untouched.
pub fn uninstall_hooks(settings: &mut Value) -> bool {
    let Some(hooks) = settings.get_mut("hooks").and_then(Value::as_object_mut) else { return false };
    let mut changed = false;
    let mut emptied_events = Vec::new();
    for (event, groups) in hooks.iter_mut() {
        let Some(groups) = groups.as_array_mut() else { continue };
        let before = groups.len();
        groups.retain_mut(|g| {
            let Some(list) = g.get_mut("hooks").and_then(Value::as_array_mut) else { return true };
            let n = list.len();
            list.retain(|h| !is_ours(h));
            changed |= list.len() != n;
            // Drop a group only if it became empty because of us.
            !(list.is_empty() && n > 0)
        });
        if groups.is_empty() && before > 0 {
            emptied_events.push(event.clone());
        }
    }
    for e in emptied_events {
        hooks.remove(&e);
    }
    changed
}

pub fn install_hooks(settings: &mut Value) -> Result<(), String> {
    if !settings.is_object() {
        return Err("~/.claude/settings.json is not a JSON object".into());
    }
    let permissions = permission_hook_installed(settings);
    uninstall_hooks(settings);
    if permissions {
        set_permission_hook(settings, true)?;
    }
    add_hooks(settings, HOOK_EVENTS, json!({ "type": "command", "command": hook_command(), "timeout": 5 }))
}

pub fn set_gemini_hooks(settings: &mut Value, on: bool) -> Result<(), String> {
    uninstall_hooks(settings);
    if on {
        // Milliseconds here, seconds in the other two.
        add_hooks(settings, GEMINI_EVENTS, json!({ "name": "duri", "type": "command", "command": gemini_command(), "timeout": 5000 }))?;
    }
    Ok(())
}

const CODEX_EVENTS: &[(&str, Option<&str>)] = &[("PermissionRequest", None)];

pub fn set_codex_hook(settings: &mut Value, on: bool) -> Result<(), String> {
    uninstall_hooks(settings);
    if on {
        let timeout = CODEX_WAIT_MS / 1000 + 10;
        let hook = json!({ "type": "command", "command": codex_command(), "timeout": timeout, "statusMessage": "Waiting for an answer in Duri" });
        add_hooks(settings, CODEX_EVENTS, hook)?;
    }
    Ok(())
}

fn add_hooks(settings: &mut Value, events: &[(&str, Option<&str>)], hook: Value) -> Result<(), String> {
    let root = settings.as_object_mut().ok_or("the settings file is not a JSON object")?;
    let hooks = root.entry("hooks").or_insert_with(|| json!({}));
    let hooks = hooks.as_object_mut().ok_or("\"hooks\" is not an object")?;
    for (event, matcher) in events {
        let mut group = json!({ "hooks": [hook] });
        if let Some(m) = matcher {
            group.as_object_mut().unwrap().insert("matcher".into(), json!(m));
        }
        let list = hooks.entry(*event).or_insert_with(|| json!([]));
        list.as_array_mut().ok_or(format!("hooks.{event} is not an array"))?.push(group);
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Runtime

/// Permission prompts waiting for an answer: the open HTTP request of each
/// hook, answered once the person decides (or the wait runs out).
type Pending = HashMap<String, Waiting>;

struct Waiting {
    request: tiny_http::Request,
    /// When it goes back to the terminal.
    until: i64,
    /// What an Allow has to give back, for the tools that need it.
    input: Option<Value>,
}

pub struct Sessions {
    book: Mutex<Book>,
    pending: Mutex<Pending>,
    server_running: Mutex<bool>,
    home: Option<PathBuf>,
}

fn emit(app: &AppHandle, book: &Book) {
    let _ = app.emit(EVENT, book.list());
}

fn with_book(app: &AppHandle, f: impl FnOnce(&mut Book) -> bool) {
    {
        let state = app.state::<Sessions>();
        let Ok(mut book) = state.book.lock() else { return };
        if !f(&mut book) {
            return;
        }
        emit(app, &book);
    }
    tell_phones(app);
}

/// Sends phones the prompts when they changed. Outside the book's lock: the
/// connections' lock is taken here, and a connection subscribing takes the book's.
fn tell_phones(app: &AppHandle) {
    static SENT: Mutex<Vec<Prompt>> = Mutex::new(Vec::new());
    // Held to the end, so the last one sent is the latest.
    let Ok(mut sent) = SENT.lock() else { return };
    let Some(now) = prompts(app) else { return };
    if *sent == now {
        return;
    }
    for (topic, list) in [(PROMPTS, now.clone()), (CLAUDE_PROMPTS, claudes(now.clone()))] {
        if let Ok(json) = serde_json::to_string(&list) {
            crate::remote::publish(app, topic, &json);
        }
    }
    *sent = now;
}

pub fn list(app: &AppHandle) -> Option<Vec<Session>> {
    Some(app.try_state::<Sessions>()?.book.lock().ok()?.list())
}

pub fn prompts(app: &AppHandle) -> Option<Vec<Prompt>> {
    Some(app.try_state::<Sessions>()?.book.lock().ok()?.prompts())
}

/// Those for [`CLAUDE_PROMPTS`].
pub fn claudes(mut prompts: Vec<Prompt>) -> Vec<Prompt> {
    prompts.retain(|p| p.agent == Agent::Claude);
    prompts
}

/// Whether a phone is there to show the prompts of `topic`.
pub fn set_remote(topic: &str, on: bool) {
    if topic == PROMPTS { &PHONE } else { &CLAUDE_PHONE }.store(on, Ordering::SeqCst);
}

pub fn follow_codex(on: bool) {
    FOLLOW_CODEX.store(on, Ordering::SeqCst);
}

pub fn init(app: &AppHandle) {
    follow_codex(crate::settings::load(&app.state::<std::sync::Arc<crate::db::Db>>()).codex_sessions);
    let home = app.path().home_dir().ok();
    app.manage(Sessions {
        book: Mutex::new(Book::default()),
        pending: Mutex::new(HashMap::new()),
        server_running: Mutex::new(false),
        home: home.clone(),
    });
    spawn_server(app.clone());
    spawn_permission_timeouts(app.clone());
    if let Some(home) = home {
        spawn_codex_watcher(app.clone(), home.join(".codex").join("sessions"));
    }
}

/// Whether a request comes from a hook on this PC rather than a web page:
/// browsers add `Origin`, and a site whose name was pointed at 127.0.0.1
/// gives itself away in `Host`.
fn from_this_pc(headers: &[tiny_http::Header]) -> bool {
    let host = format!("127.0.0.1:{PORT}");
    !headers.iter().any(|h| h.field.equiv("Origin"))
        && headers.iter().any(|h| h.field.equiv("Host") && h.value.as_str() == host)
}

fn spawn_server(app: AppHandle) {
    std::thread::Builder::new()
        .name("duri-sessions-http".into())
        .spawn(move || {
            let server = match tiny_http::Server::http(("127.0.0.1", PORT)) {
                Ok(s) => s,
                Err(e) => {
                    log::error!("sessions endpoint failed to start on port {PORT}: {e}");
                    return;
                }
            };
            if let Ok(mut r) = app.state::<Sessions>().server_running.lock() {
                *r = true;
            }
            for mut req in server.incoming_requests() {
                if !from_this_pc(req.headers()) {
                    let _ = req.respond(tiny_http::Response::empty(403));
                    continue;
                }
                // Read-only view of the current list, for debugging integrations.
                if req.method() == &tiny_http::Method::Get && req.url() == LIST_PATH {
                    let list = app.state::<Sessions>().book.lock().map(|b| b.list()).unwrap_or_default();
                    let body = serde_json::to_string(&list).unwrap_or_else(|_| "[]".into());
                    let header = tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap();
                    let _ = req.respond(tiny_http::Response::from_string(body).with_header(header));
                    continue;
                }
                let post = req.method() == &tiny_http::Method::Post;
                let asks = match req.url() {
                    PERMISSION_PATH if post => Some((Agent::Claude, PERMISSION_WAIT_MS)),
                    CODEX_PERMISSION_PATH if post => Some((Agent::Codex, CODEX_WAIT_MS)),
                    _ => None,
                };
                if let Some((agent, wait)) = asks {
                    let mut body = Vec::new();
                    let _ = req.as_reader().take(MAX_BODY as u64).read_to_end(&mut body);
                    let ev = serde_json::from_slice::<Value>(&body).ok();
                    // Nobody would see it, or Allow and Deny don't answer it: let Claude ask in the terminal.
                    let visible = app.state::<crate::island_window::IslandState>().is_visible()
                        || PHONE.load(Ordering::SeqCst)
                        || (agent == Agent::Claude && CLAUDE_PHONE.load(Ordering::SeqCst));
                    // A Codex that was open when it was switched off still has the hook.
                    let wanted = agent != Agent::Codex || FOLLOW_CODEX.load(Ordering::SeqCst);
                    let Some(ev) = ev.filter(|ev| visible && wanted && ask::answerable(ev)) else {
                        let _ = req.respond(tiny_http::Response::empty(204));
                        continue;
                    };
                    let id = uuid::Uuid::new_v4().to_string();
                    if let Ok(mut p) = app.state::<Sessions>().pending.lock() {
                        // Codex refuses an Allow that gives anything back.
                        let input = if agent == Agent::Claude { ask::give_back(&ev) } else { None };
                        p.insert(id.clone(), Waiting { request: req, until: now_ms() + wait, input });
                    }
                    with_book(&app, |b| b.request_permission(agent, &ev, &id, now_ms()));
                    continue;
                }
                let agent = match req.url() {
                    HOOK_PATH if post => Some(Agent::Claude),
                    GEMINI_PATH if post => Some(Agent::Gemini),
                    _ => None,
                };
                if let Some(agent) = agent {
                    let mut body = Vec::new();
                    let _ = req.as_reader().take(MAX_BODY as u64).read_to_end(&mut body);
                    if let Ok(ev) = serde_json::from_slice::<Value>(&body) {
                        let asks = agent == Agent::Gemini && ev.get("hook_event_name").and_then(Value::as_str) == Some("Notification");
                        with_book(&app, |b| {
                            if asks {
                                b.request_permission(agent, &ev, &uuid::Uuid::new_v4().to_string(), now_ms())
                            } else {
                                b.apply_hook(agent, &ev, now_ms())
                            }
                        });
                    }
                }
                let _ = req.respond(tiny_http::Response::empty(if agent.is_some() { 204 } else { 404 }));
            }
        })
        .expect("failed to spawn sessions server");
}

/// Sends the answer to a waiting hook and updates the session. False when
/// nothing waits for it any more.
pub fn answer_permission(app: &AppHandle, perm_id: &str, answer: Answer) -> bool {
    let request = app.state::<Sessions>().pending.lock().ok().and_then(|mut p| p.remove(perm_id));
    let waited = request.is_some();
    if let Some(Waiting { request: req, input, .. }) = request {
        let _ = match permission_output(answer, input.as_ref()) {
            Some(body) => {
                let header = tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap();
                req.respond(tiny_http::Response::from_string(body).with_header(header))
            }
            None => req.respond(tiny_http::Response::empty(204)),
        };
    }
    with_book(app, |b| b.resolve_permission(perm_id, answer, now_ms()));
    waited
}

/// The client ports connected to `port` on this PC; `None` when Windows doesn't say.
fn connected_to(port: u16) -> Option<Vec<u16>> {
    use windows::Win32::NetworkManagement::IpHelper::{GetTcpTable2, MIB_TCPTABLE2, MIB_TCP_STATE_ESTAB};
    let mut size = 32 * 1024;
    // The table can grow between two calls.
    for _ in 0..4 {
        // u32s, for the table's alignment.
        let mut buf = vec![0u32; (size as usize).div_ceil(4)];
        let table = buf.as_mut_ptr().cast::<MIB_TCPTABLE2>();
        match unsafe { GetTcpTable2(Some(table), &mut size, false) } {
            0 => {
                let rows = unsafe { std::slice::from_raw_parts((&raw const (*table).table).cast(), (*table).dwNumEntries as usize) };
                let host_order = |p: u32| u16::from_be(p as u16);
                return Some(
                    rows.iter()
                        .filter(|r: &&windows::Win32::NetworkManagement::IpHelper::MIB_TCPROW2| {
                            r.dwState == MIB_TCP_STATE_ESTAB.0 as u32 && host_order(r.dwLocalPort) == port
                        })
                        .map(|r| host_order(r.dwRemotePort))
                        .collect(),
                );
            }
            122 => {} // ERROR_INSUFFICIENT_BUFFER: `size` now says how much
            _ => return None,
        }
    }
    None
}

/// Hands prompts nobody answered back to the terminal, and drops those whose
/// hook hung up.
fn spawn_permission_timeouts(app: AppHandle) {
    std::thread::Builder::new()
        .name("duri-permission-timeouts".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(1));
            let now = now_ms();
            with_book(&app, |b| b.expire_notices(now));
            let over: Vec<(String, Answer)> = {
                let state = app.state::<Sessions>();
                let Ok(pending) = state.pending.lock() else { continue };
                if pending.is_empty() {
                    continue;
                }
                let connected = connected_to(PORT);
                let gone = |w: &Waiting| {
                    let port = w.request.remote_addr().map(|a| a.port());
                    port.zip(connected.as_ref()).is_some_and(|(port, open)| !open.contains(&port))
                };
                pending
                    .iter()
                    .filter_map(|(id, w)| {
                        let answer = if gone(w) {
                            Answer::Gone
                        } else if now > w.until {
                            Answer::Terminal
                        } else {
                            return None;
                        };
                        Some((id.clone(), answer))
                    })
                    .collect()
            };
            for (id, answer) in over {
                answer_permission(&app, &id, answer);
            }
        })
        .expect("failed to spawn permission timeout thread");
}

fn mtime_ms(p: &Path) -> i64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64)
}

/// The newest `n` entries of a directory, by name (Codex uses zero-padded dates).
fn newest_dirs(dir: &Path, n: usize) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .map(|r| r.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.is_dir()).collect())
        .unwrap_or_default();
    v.sort();
    v.into_iter().rev().take(n).collect()
}

fn recent_codex_files(root: &Path, now: i64) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for year in newest_dirs(root, 2) {
        for month in newest_dirs(&year, 2) {
            for day in newest_dirs(&month, 2) {
                if let Ok(rd) = fs::read_dir(&day) {
                    for e in rd.flatten() {
                        let p = e.path();
                        if p.extension().is_some_and(|x| x == "jsonl") && now - mtime_ms(&p) < CODEX_RECENT_MS {
                            files.push(p);
                        }
                    }
                }
            }
        }
    }
    files
}

/// The session's id in "rollout-2026-12-24T10-00-00-<uuid>", as its hooks give it.
fn codex_id(stem: &str) -> &str {
    let at = stem.len().saturating_sub(36);
    stem.get(at..).filter(|id| uuid::Uuid::parse_str(id).is_ok()).unwrap_or(stem)
}

fn spawn_codex_watcher(app: AppHandle, root: PathBuf) {
    std::thread::Builder::new()
        .name("duri-sessions-codex".into())
        .spawn(move || {
            let mut offsets: HashMap<PathBuf, u64> = HashMap::new();
            loop {
                let now = now_ms();
                with_book(&app, |b| b.prune(now));
                if !FOLLOW_CODEX.load(Ordering::SeqCst) {
                    // Read from the start again when it's back on, dated by the files.
                    offsets.clear();
                    with_book(&app, |b| b.forget(Agent::Codex));
                } else if root.is_dir() {
                    for path in recent_codex_files(&root, now) {
                        let offset = offsets.get(&path).copied().unwrap_or(0);
                        let Ok(mut f) = fs::File::open(&path) else { continue };
                        let len = f.metadata().map(|m| m.len()).unwrap_or(0);
                        if len <= offset {
                            continue;
                        }
                        let mut buf = String::new();
                        if f.seek(SeekFrom::Start(offset)).is_err() || f.read_to_string(&mut buf).is_err() {
                            continue;
                        }
                        // Only consume complete lines; a partial last line is re-read next time.
                        let complete = buf.rfind('\n').map_or(0, |i| i + 1);
                        offsets.insert(path.clone(), offset + complete as u64);
                        // Lines from a file's first read are history: date them by the file.
                        let at = if offset == 0 { mtime_ms(&path) } else { now };
                        let key = path.file_stem().map(|s| codex_id(&s.to_string_lossy()).to_string()).unwrap_or_default();
                        with_book(&app, |b| {
                            let mut changed = false;
                            for line in buf[..complete].lines() {
                                if let Ok(v) = serde_json::from_str::<Value>(line) {
                                    changed |= b.apply_codex(&key, &v, at);
                                }
                            }
                            changed
                        });
                    }
                }
                std::thread::sleep(Duration::from_millis(1500));
            }
        })
        .expect("failed to spawn codex watcher");
}

/// Where each tool keeps its hooks.
fn settings_path(state: &Sessions, agent: Agent) -> Result<PathBuf, String> {
    let (dir, file) = match agent {
        Agent::Claude => (".claude", "settings.json"),
        Agent::Codex => (".codex", "hooks.json"),
        Agent::Gemini => (".gemini", "settings.json"),
    };
    state.home.as_ref().map(|h| h.join(dir).join(file)).ok_or("home folder not found".into())
}

fn read_settings(path: &Path) -> Result<Value, String> {
    match fs::read_to_string(path) {
        Ok(s) if s.trim().is_empty() => Ok(json!({})),
        Ok(s) => serde_json::from_str(&s).map_err(|e| format!("could not parse {}: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(e) => Err(e.to_string()),
    }
}

fn write_settings(path: &Path, value: &Value) -> Result<(), String> {
    if path.exists() {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let backup = path.with_extension(format!("json.duri-backup-{stamp}"));
        fs::copy(path, &backup).map_err(|e| format!("backup failed: {e}"))?;
    } else if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())? + "\n";
    let tmp = path.with_extension("json.duri-tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookStatus {
    installed: bool,
    server_running: bool,
    /// Permission prompts are answered from the island.
    permissions: bool,
    codex_permissions: bool,
    gemini: bool,
}

/// Answers a permission prompt shown in the island: "allow", "deny" or "terminal".
#[tauri::command]
pub fn session_permission(app: AppHandle, id: String, answer: String) -> Result<(), String> {
    answer_text(&app, &id, &answer).map(|_| ())
}

/// The same from a phone, which is told when it was too late ("gone").
pub fn answer_from_phone(app: &AppHandle, id: &str, answer: &str) -> Result<(), String> {
    if answer_text(app, id, answer)? { Ok(()) } else { Err("gone".into()) }
}

fn answer_text(app: &AppHandle, id: &str, answer: &str) -> Result<bool, String> {
    let answer = match answer {
        "allow" => Answer::Allow,
        "deny" => Answer::Deny,
        "terminal" => Answer::Terminal,
        other => return Err(format!("unknown answer: {other}")),
    };
    Ok(answer_permission(app, id, answer))
}

/// Turns answering permission prompts from the island on or off.
#[tauri::command]
pub fn claude_permissions_set(state: State<'_, Sessions>, on: bool) -> Result<(), String> {
    let path = settings_path(&state, Agent::Claude)?;
    let mut settings = read_settings(&path)?;
    set_permission_hook(&mut settings, on)?;
    write_settings(&path, &settings)
}

/// The same for Codex, whose sessions need no hooks.
#[tauri::command]
pub fn codex_permissions_set(state: State<'_, Sessions>, on: bool) -> Result<(), String> {
    let path = settings_path(&state, Agent::Codex)?;
    let mut settings = read_settings(&path)?;
    set_codex_hook(&mut settings, on)?;
    write_settings(&path, &settings)
}

/// Follows Gemini CLI's sessions, or stops.
#[tauri::command]
pub fn gemini_hooks_set(state: State<'_, Sessions>, on: bool) -> Result<(), String> {
    let path = settings_path(&state, Agent::Gemini)?;
    let mut settings = read_settings(&path)?;
    set_gemini_hooks(&mut settings, on)?;
    write_settings(&path, &settings)
}

#[tauri::command]
pub fn sessions_get(state: State<'_, Sessions>) -> Result<Vec<Session>, String> {
    Ok(state.book.lock().map_err(|e| e.to_string())?.list())
}

#[tauri::command]
pub fn session_dismiss(app: AppHandle, id: String) {
    with_book(&app, |b| b.dismiss(&id));
}

#[tauri::command]
pub fn claude_hooks_status(state: State<'_, Sessions>) -> Result<HookStatus, String> {
    let settings = read_settings(&settings_path(&state, Agent::Claude)?)?;
    // A file Duri can't read says so when the person connects.
    let has = |agent, events| settings_path(&state, agent).and_then(|p| read_settings(&p)).is_ok_and(|s| hooks_installed(&s, events));
    Ok(HookStatus {
        installed: hooks_installed(&settings, HOOK_EVENTS),
        codex_permissions: has(Agent::Codex, CODEX_EVENTS),
        gemini: has(Agent::Gemini, GEMINI_EVENTS),
        server_running: state.server_running.lock().map(|r| *r).unwrap_or(false),
        permissions: permission_hook_installed(&settings),
    })
}

#[tauri::command]
pub fn claude_hooks_install(state: State<'_, Sessions>) -> Result<(), String> {
    let path = settings_path(&state, Agent::Claude)?;
    let mut settings = read_settings(&path)?;
    install_hooks(&mut settings)?;
    write_settings(&path, &settings)
}

#[tauri::command]
pub fn claude_hooks_uninstall(state: State<'_, Sessions>) -> Result<(), String> {
    let path = settings_path(&state, Agent::Claude)?;
    let mut settings = read_settings(&path)?;
    if uninstall_hooks(&mut settings) {
        write_settings(&path, &settings)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn claude(book: &mut Book, event: &str, extra: Value, at: i64) {
        let mut ev = json!({ "session_id": "s1", "cwd": "C:\\code\\duri", "hook_event_name": event });
        if let (Some(o), Some(e)) = (ev.as_object_mut(), extra.as_object()) {
            o.extend(e.clone());
        }
        assert!(book.apply_hook(Agent::Claude, &ev, at));
    }

    #[test]
    fn claude_session_lifecycle() {
        let mut b = Book::default();
        claude(&mut b, "SessionStart", json!({}), 1);
        let s = &b.list()[0];
        assert_eq!((s.status, s.project.as_str(), s.agent), (Status::Idle, "duri", Agent::Claude));

        claude(&mut b, "UserPromptSubmit", json!({ "prompt": "\n  fix the bug\nplease" }), 2);
        assert_eq!(b.list()[0].prompt.as_deref(), Some("fix the bug"));
        claude(&mut b, "UserPromptSubmit", json!({ "prompt": "<task-notification>done</task-notification>" }), 2);
        assert_eq!(b.list()[0].prompt.as_deref(), Some("fix the bug"));

        claude(&mut b, "PreToolUse", json!({ "tool_name": "Edit", "tool_input": { "file_path": "C:\\code\\duri\\src\\main.rs" } }), 3);
        assert_eq!(b.list()[0].detail.as_deref(), Some("Edit · main.rs"));

        claude(&mut b, "Notification", json!({ "message": "Claude needs your permission to use Bash" }), 4);
        assert_eq!(b.list()[0].status, Status::Waiting);
        assert_eq!(b.list()[0].status_since, 4);

        claude(&mut b, "PostToolUse", json!({ "tool_name": "Bash" }), 5);
        assert_eq!(b.list()[0].status, Status::Working);

        claude(&mut b, "Stop", json!({}), 6);
        assert_eq!(b.list()[0].status, Status::Done);
        // The last step stays as context after the turn ends.
        assert!(b.list()[0].detail.is_some());
        // The idle reminder does not turn a finished session into "needs you".
        claude(&mut b, "Notification", json!({ "message": "Claude is waiting for your input" }), 7);
        assert_eq!(b.list()[0].status, Status::Done);
        assert_eq!(b.list()[0].status_since, 6);

        claude(&mut b, "SessionEnd", json!({}), 8);
        assert!(b.list().is_empty());
    }

    #[test]
    fn ignores_payloads_without_session() {
        let mut b = Book::default();
        assert!(!b.apply_hook(Agent::Claude, &json!({ "hook_event_name": "Stop" }), 1));
    }

    #[test]
    fn codex_rollout_lines() {
        let mut b = Book::default();
        let lines = [
            json!({ "type": "session_meta", "payload": { "id": "x", "cwd": "/home/me/game" } }),
            json!({ "type": "event_msg", "payload": { "type": "user_message", "message": "add tests" } }),
            json!({ "type": "event_msg", "payload": { "type": "exec_command_begin", "command": ["cargo", "test"] } }),
        ];
        for l in &lines {
            assert!(b.apply_codex("rollout-1", l, 10));
        }
        let s = &b.list()[0];
        assert_eq!((s.agent, s.project.as_str(), s.status), (Agent::Codex, "game", Status::Working));
        assert_eq!(s.prompt.as_deref(), Some("add tests"));
        assert_eq!(s.detail.as_deref(), Some("shell · cargo test"));

        b.apply_codex("rollout-1", &json!({ "type": "event_msg", "payload": { "type": "exec_approval_request" } }), 11);
        assert_eq!(b.list()[0].status, Status::Waiting);
        b.apply_codex("rollout-1", &json!({ "type": "event_msg", "payload": { "type": "task_complete" } }), 12);
        assert_eq!(b.list()[0].status, Status::Done);
        assert!(!b.apply_codex("rollout-1", &json!({ "type": "event_msg", "payload": { "type": "token_count" } }), 13));
    }

    /// As Codex 0.180 writes them (recorded 24 December 2026).
    #[test]
    fn codex_rollout_lines_of_late_2026() {
        let mut b = Book::default();
        let said = json!({ "type": "event_msg", "payload": { "type": "item_completed", "item": { "type": "UserMessage", "content": [{ "type": "text", "text": "make a folder" }] } } });
        let call = json!({ "type": "response_item", "payload": { "type": "function_call", "name": "exec_command", "arguments": "{\"cmd\":\"mkdir x\"}" } });
        let ran = json!({ "type": "event_msg", "payload": { "type": "item_completed", "item": { "type": "CommandExecution" } } });
        assert!(b.apply_codex("r", &said, 1) && b.apply_codex("r", &call, 2) && !b.apply_codex("r", &ran, 3));
        let s = &b.list()[0];
        assert_eq!((s.status, s.prompt.as_deref(), s.detail.as_deref()), (Status::Working, Some("make a folder"), Some("shell · mkdir x")));
        assert!(!b.forget(Agent::Gemini) && b.forget(Agent::Codex) && b.list().is_empty());
    }

    #[test]
    fn prune_and_order() {
        let mut b = Book::default();
        b.apply_hook(Agent::Claude, &json!({ "session_id": "old", "hook_event_name": "UserPromptSubmit" }), 0);
        b.apply_hook(Agent::Claude, &json!({ "session_id": "a", "hook_event_name": "Stop" }), 100);
        b.apply_hook(Agent::Claude, &json!({ "session_id": "b", "hook_event_name": "Notification", "message": "needs permission" }), 50);
        assert_eq!(b.list().iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), ["b", "old", "a"]);
        assert!(b.prune(WORKING_TIMEOUT_MS + 1));
        assert_eq!(b.sessions["old"].status, Status::Idle);
        assert!(b.prune(STALE_MS + 200));
        assert!(b.list().is_empty());
    }

    #[test]
    fn hook_install_keeps_existing_hooks_and_is_reversible() {
        let original = json!({
            "theme": "dark",
            "hooks": {
                "PreToolUse": [{ "matcher": "Grep", "hooks": [{ "type": "command", "command": "mine.cmd" }] }]
            }
        });
        let mut s = original.clone();
        assert!(!hooks_installed(&s, HOOK_EVENTS));
        install_hooks(&mut s).unwrap();
        assert!(hooks_installed(&s, HOOK_EVENTS));
        assert_eq!(s["hooks"]["PreToolUse"].as_array().unwrap().len(), 2);
        assert_eq!(s["hooks"]["PreToolUse"][1]["matcher"], "*");

        // Installing twice doesn't duplicate.
        install_hooks(&mut s).unwrap();
        assert_eq!(s["hooks"]["PreToolUse"].as_array().unwrap().len(), 2);

        assert!(uninstall_hooks(&mut s));
        assert_eq!(s, original);
        assert!(!uninstall_hooks(&mut s));
    }

    #[test]
    fn permission_prompt_lifecycle() {
        let mut b = Book::default();
        let ev = json!({ "session_id": "s1", "cwd": "C:/code/app", "tool_name": "Bash", "tool_input": { "command": "npm test" } });
        assert!(b.request_permission(Agent::Claude, &ev, "p1", 10));
        let s = &b.list()[0];
        assert_eq!(s.status, Status::Waiting);
        assert_eq!(s.permissions[0].detail, "Bash · npm test");

        // Answering clears it and Claude carries on.
        assert!(b.resolve_permission("p1", Answer::Allow, 20));
        assert!(b.list()[0].permissions.is_empty());
        assert_eq!(b.list()[0].status, Status::Working);
        assert!(!b.resolve_permission("p1", Answer::Allow, 21));

        // "Answer in Terminal" leaves the session waiting for the terminal prompt.
        b.request_permission(Agent::Claude, &ev, "p2", 30);
        b.resolve_permission("p2", Answer::Terminal, 31);
        assert_eq!(b.list()[0].status, Status::Waiting);
    }

    #[test]
    fn phones_get_all_of_a_prompt_and_the_island_its_summary() {
        let mut b = Book::default();
        let long = format!("echo {}", "x".repeat(200));
        for (id, at) in [("s2", 20), ("s1", 10)] {
            let ev = json!({ "session_id": id, "cwd": "/p/app", "tool_name": "Bash", "tool_input": { "command": long } });
            b.request_permission(Agent::Claude, &ev, &format!("p-{id}"), at);
        }
        let v = serde_json::to_value(b.prompts()).unwrap();
        assert_eq!(v[0]["id"], "p-s1");
        assert_eq!((&v[0]["project"], &v[0]["tool"], &v[0]["body"]), (&json!("app"), &json!("Bash"), &json!(long)));
        assert!(!serde_json::to_string(&b.list()).unwrap().contains(&long));
        b.resolve_permission("p-s1", Answer::Allow, 30);
        assert_eq!(b.prompts().len(), 1);
    }

    #[test]
    fn stale_permission_prompt_clears_when_claude_moves_on() {
        let mut b = Book::default();
        let ev = json!({ "session_id": "s1", "tool_name": "Edit" });
        b.request_permission(Agent::Claude, &ev, "p1", 10);
        claude(&mut b, "Notification", json!({ "message": "Claude needs your permission to use Edit" }), 11);
        assert_eq!(b.list()[0].permissions.len(), 1);
        claude(&mut b, "PostToolUse", json!({ "tool_name": "Edit" }), 12);
        assert!(b.list()[0].permissions.is_empty());

        // The person typed something else instead of answering.
        b.request_permission(Agent::Claude, &ev, "p2", 20);
        claude(&mut b, "UserPromptSubmit", json!({ "prompt": "no, wait" }), 21);
        assert!(b.list()[0].permissions.is_empty());
    }

    /// The order and fields Claude Code really sent for two subagents
    /// (recorded 24 December 2026).
    #[test]
    fn two_subagents_ask_at_once() {
        let bash = |agent: &str, dir: &str| json!({ "session_id": "s1", "agent_id": agent, "tool_name": "Bash", "tool_input": { "command": format!("mkdir {dir}") } });
        let shown = |b: &Book| {
            let v = serde_json::to_value(&b.list()[0]).unwrap();
            (v["permission"]["id"].as_str().map(str::to_string), v["status"].as_str().unwrap().to_string(), b.list()[0].status_since)
        };
        let is = |id: &str, since: i64| (Some(id.to_string()), "waiting".to_string(), since);
        let mut b = Book::default();
        b.request_permission(Agent::Claude, &bash("a1", "one"), "p1", 10);
        claude(&mut b, "PreToolUse", bash("a2", "two"), 11);
        assert_eq!(shown(&b), is("p1", 10));
        b.request_permission(Agent::Claude, &bash("a2", "two"), "p2", 12);
        // The main turn stops while its subagents still ask.
        claude(&mut b, "Stop", json!({}), 13);
        assert_eq!(b.prompts().len(), 2);
        assert_eq!(shown(&b), is("p1", 12));

        // Answered in the terminal: only its own prompt goes, the next one alerts anew.
        claude(&mut b, "PostToolUse", bash("a1", "one"), 20);
        assert_eq!(shown(&b), is("p2", 20));
        b.resolve_permission("p2", Answer::Allow, 30);
        assert_eq!(shown(&b), (None, "working".into(), 30));
    }

    #[test]
    fn a_hook_that_hangs_up_takes_its_prompt_along() {
        let server = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = server.local_addr().unwrap().port();
        let hook = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        let (_open, from) = server.accept().unwrap();
        assert!(connected_to(port).unwrap().contains(&from.port()));
        drop(hook);
        std::thread::sleep(Duration::from_millis(100));
        assert!(!connected_to(port).unwrap().contains(&from.port()));

        let mut b = Book::default();
        b.request_permission(Agent::Claude, &json!({ "session_id": "s1", "tool_name": "Bash" }), "p1", 10);
        assert!(b.resolve_permission("p1", Answer::Gone, 11));
        assert_eq!((b.list()[0].status, b.prompts().len()), (Status::Idle, 0));
    }

    #[test]
    fn gemini_reports_and_asks() {
        let mut b = Book::default();
        let ev = |event: &str, extra: Value| {
            let mut ev = json!({ "session_id": "g1", "cwd": "C:\\code\\game", "hook_event_name": event });
            ev.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
            ev
        };
        b.apply_hook(Agent::Gemini, &ev("BeforeAgent", json!({ "prompt": "add tests" })), 1);
        b.apply_hook(Agent::Gemini, &ev("BeforeTool", json!({ "tool_name": "run_shell_command", "tool_input": { "command": "npm test" } })), 2);
        let s = &b.list()[0];
        assert_eq!((s.agent, s.status, s.prompt.as_deref()), (Agent::Gemini, Status::Working, Some("add tests")));
        assert_eq!(s.detail.as_deref(), Some("run_shell_command · npm test"));

        let asks = ev("Notification", json!({ "notification_type": "ToolPermission", "message": "Tool Shell requires execution", "details": { "type": "exec", "command": "npm test" } }));
        b.request_permission(Agent::Gemini, &asks, "p1", 3);
        assert_eq!((b.list()[0].status, b.list()[0].detail.as_deref()), (Status::Waiting, Some("Shell · npm test")));
        // The island can't answer it, and old phones don't get it.
        assert!(serde_json::to_value(&b.list()[0]).unwrap()["permission"].is_null());
        let prompts = serde_json::to_value(b.prompts()).unwrap();
        assert_eq!((&prompts[0]["agent"], &prompts[0]["answerable"]), (&json!("gemini"), &json!(false)));
        assert!(claudes(b.prompts()).is_empty());

        assert!(!b.expire_notices(4));
        assert!(b.expire_notices(4 + PERMISSION_WAIT_MS));
        b.request_permission(Agent::Gemini, &asks, "p2", 5);
        b.apply_hook(Agent::Gemini, &ev("AfterAgent", json!({ "prompt_response": "ok" })), 6);
        assert_eq!((b.list()[0].status, b.prompts().len()), (Status::Done, 0));
    }

    #[test]
    fn codex_asks_in_the_session_its_file_made() {
        let id = "0196f3a2-1111-7abc-8def-0123456789ab";
        assert_eq!(codex_id(&format!("rollout-2026-12-24T10-00-00-{id}")), id);
        assert_eq!(codex_id("rollout-1"), "rollout-1");
        let mut b = Book::default();
        b.apply_codex(id, &json!({ "type": "session_meta", "payload": { "cwd": "/p/game" } }), 1);
        let ev = json!({ "session_id": id, "cwd": "/p/game", "tool_name": "Bash", "tool_input": { "command": "npm i", "description": null } });
        b.request_permission(Agent::Codex, &ev, "p1", 2);
        assert_eq!((b.list().len(), b.list()[0].status), (1, Status::Waiting));
        // Another call of the same turn doesn't hide it; the end of the turn does.
        b.apply_codex(id, &json!({ "type": "response_item", "payload": { "type": "function_call", "name": "shell" } }), 3);
        assert_eq!((b.list()[0].status, b.prompts().len()), (Status::Waiting, 1));
        b.apply_codex(id, &json!({ "type": "event_msg", "payload": { "type": "turn_aborted" } }), 4);
        assert_eq!((b.list()[0].status, b.prompts().len()), (Status::Done, 0));
    }

    #[test]
    fn codex_and_gemini_hooks_are_reversible() {
        let mine = json!({ "hooks": { "PermissionRequest": [{ "hooks": [{ "type": "command", "command": "mine" }] }], "BeforeTool": [{ "hooks": [{ "type": "command", "command": "mine" }] }] } });
        for (set, events) in [(set_codex_hook as fn(&mut Value, bool) -> Result<(), String>, CODEX_EVENTS), (set_gemini_hooks, GEMINI_EVENTS)] {
            let mut s = mine.clone();
            assert!(!hooks_installed(&s, events));
            set(&mut s, true).unwrap();
            set(&mut s, true).unwrap();
            assert!(hooks_installed(&s, events));
            set(&mut s, false).unwrap();
            assert_eq!(s, mine);
        }
    }

    #[test]
    fn disconnect_cleans_a_group_shared_with_the_persons_hooks() {
        let mine = json!({ "type": "command", "command": "mine.cmd" });
        let mut s = json!({ "hooks": { "Stop": [{ "hooks": [mine, { "type": "command", "command": hook_command() }] }] } });
        assert!(uninstall_hooks(&mut s));
        assert_eq!(s, json!({ "hooks": { "Stop": [{ "hooks": [mine] }] } }));
        assert!(!uninstall_hooks(&mut s));
    }

    #[test]
    fn web_pages_are_turned_away() {
        let h = |list: &[(&str, &str)]| -> Vec<tiny_http::Header> {
            list.iter().map(|(k, v)| tiny_http::Header::from_bytes(*k, *v).unwrap()).collect()
        };
        assert!(from_this_pc(&h(&[("Host", "127.0.0.1:47321"), ("User-Agent", "curl")])));
        assert!(!from_this_pc(&h(&[("Host", "127.0.0.1:47321"), ("origin", "https://evil.example")])));
        assert!(!from_this_pc(&h(&[("Host", "evil.example:47321")])));
        assert!(!from_this_pc(&h(&[])));
    }

    #[test]
    fn permission_output_matches_claude_code() {
        let allow: Value = serde_json::from_str(&permission_output(Answer::Allow, None).unwrap()).unwrap();
        assert_eq!(allow["hookSpecificOutput"]["hookEventName"], "PermissionRequest");
        assert_eq!(allow["hookSpecificOutput"]["decision"]["behavior"], "allow");
        let deny: Value = serde_json::from_str(&permission_output(Answer::Deny, None).unwrap()).unwrap();
        assert_eq!(deny["hookSpecificOutput"]["decision"]["behavior"], "deny");
        assert!(deny["hookSpecificOutput"]["decision"]["message"].is_string());
        assert_eq!(permission_output(Answer::Terminal, None), None);
        let plan = json!({ "plan": "Do it" });
        let allow: Value = serde_json::from_str(&permission_output(Answer::Allow, Some(&plan)).unwrap()).unwrap();
        assert_eq!(allow["hookSpecificOutput"]["decision"]["updatedInput"], plan);
    }

    #[test]
    fn permission_hook_is_optional_and_reversible() {
        let original = json!({
            "hooks": {
                "PermissionRequest": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "mine.cmd" }] }]
            }
        });
        let mut s = original.clone();
        install_hooks(&mut s).unwrap();
        assert!(!permission_hook_installed(&s));

        set_permission_hook(&mut s, true).unwrap();
        assert!(permission_hook_installed(&s));
        assert_eq!(s["hooks"]["PermissionRequest"].as_array().unwrap().len(), 2);
        // Reconnecting keeps it, and doesn't duplicate it.
        install_hooks(&mut s).unwrap();
        set_permission_hook(&mut s, true).unwrap();
        assert_eq!(s["hooks"]["PermissionRequest"].as_array().unwrap().len(), 2);

        set_permission_hook(&mut s, false).unwrap();
        assert!(!permission_hook_installed(&s));
        // Disconnecting removes every Duri hook, the permission one included.
        set_permission_hook(&mut s, true).unwrap();
        uninstall_hooks(&mut s);
        assert_eq!(s, original);
    }

    #[test]
    fn hook_install_on_empty_settings() {
        let mut s = json!({});
        install_hooks(&mut s).unwrap();
        assert!(hooks_installed(&s, HOOK_EVENTS));
        uninstall_hooks(&mut s);
        assert_eq!(s, json!({ "hooks": {} }));
        assert!(install_hooks(&mut json!([])).is_err());
    }

    #[test]
    fn names_and_snippets() {
        assert_eq!(project_name("C:\\a\\b\\"), "b");
        assert_eq!(project_name("/x/y"), "y");
        assert_eq!(snippet("abcdef", 4), "abc…");
        assert_eq!(describe_tool("Bash", &json!({ "command": "cargo test --all" })), "Bash · cargo test --all");
        assert_eq!(describe_tool("TodoWrite", &json!({})), "TodoWrite");
    }
}
