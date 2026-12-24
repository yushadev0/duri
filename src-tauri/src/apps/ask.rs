//! What a permission prompt of Claude Code, Codex or Gemini CLI is about, in full, for Duri Mobile.
//!
//! The island says it in a line, next to the terminal that has the rest. A
//! phone may be in another room, so whoever allows something there has to see
//! all of it: nothing the tool was given is left out without saying so.

use serde::Serialize;
use serde_json::{json, Value};

/// The longest part sent, in characters.
const MAX: usize = 20_000;

/// Mirrors `AgentPrompt` in packages/protocol.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Ask {
    pub tool: String,
    /// Claude's own words on what it is for.
    pub reason: Option<String>,
    pub file: Option<String>,
    /// The command, the file's new text, the link or the plan.
    pub body: String,
    /// Each line of `body` starts with "-", "+" or a space.
    pub diff: bool,
    /// Everything else the tool was given, "name: value" by line.
    pub rest: Option<String>,
    /// Some of it was too long to send.
    pub cut: bool,
}

/// Whether Allow and Deny are an answer. A question from Claude wants a
/// choice, and a plan without its text can't be judged: those are left to the
/// terminal.
pub fn answerable(ev: &Value) -> bool {
    match ev.get("tool_name").and_then(Value::as_str) {
        Some("AskUserQuestion") => false,
        Some("ExitPlanMode") => ev.pointer("/tool_input/plan").and_then(Value::as_str).is_some_and(|p| !p.trim().is_empty()),
        _ => true,
    }
}

/// Claude Code takes an Allow for a plan only with the plan given back.
pub fn give_back(ev: &Value) -> Option<Value> {
    (ev.get("tool_name").and_then(Value::as_str) == Some("ExitPlanMode")).then(|| ev.get("tool_input").cloned()).flatten()
}

/// What Gemini CLI says it asks about (`details` of its Notification hook).
pub fn of_gemini(details: &Value) -> Ask {
    let text = |key: &str| details.get(key).and_then(Value::as_str).unwrap_or_default();
    match text("type") {
        "exec" => of("Shell", &json!({ "command": text("command") })),
        "edit" => {
            let diff = text("fileDiff");
            // Without the header that names the file again.
            let hunks = diff.find("@@").map_or(diff, |i| &diff[i..]);
            Ask { diff: true, ..of("Edit", &json!({ "file_path": text("filePath"), "content": hunks })) }
        }
        "info" => of("WebFetch", &json!({ "url": text("prompt"), "urls": details.get("urls") })),
        "mcp" => of(text("toolName"), &json!({ "server": text("serverName") })),
        _ => of(text("title"), &Value::Null),
    }
}

/// The first file a Codex patch touches.
fn patched(patch: &str) -> Option<&str> {
    patch.lines().find_map(|l| ["*** Update File: ", "*** Add File: ", "*** Delete File: "].iter().find_map(|p| l.strip_prefix(p)))
}

pub fn of(tool: &str, input: &Value) -> Ask {
    if tool == "apply_patch" {
        let patch = input.get("command").and_then(Value::as_str).unwrap_or_default();
        let file = patched(patch).map(|f| plain(f, &mut false));
        // Not named "Edit" by Codex, but that is what it is.
        return Ask { file, diff: true, ..of("Edit", input) };
    }
    let mut cut = false;
    let mut shown: Vec<&str> = Vec::new();
    let mut take = |keys: &[&'static str]| {
        keys.iter().find_map(|k| {
            let text = input.get(*k).and_then(Value::as_str)?;
            shown.push(k);
            Some(text.to_string())
        })
    };
    let file = take(&["file_path", "notebook_path"]);
    // Elsewhere a description may be what is sent, not what it is for.
    let reason = if matches!(tool, "Bash" | "PowerShell" | "Shell") { take(&["description"]) } else { None };
    let old = take(&["old_string"]);
    let new = take(&["new_string"]);
    let diff = old.is_some() || new.is_some();
    let body = if diff {
        changes(&old.unwrap_or_default(), &new.unwrap_or_default())
    } else {
        take(&["command", "content", "new_source", "plan", "url"]).unwrap_or_default()
    };
    let rest: Vec<String> = input
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(k, v)| !v.is_null() && !shown.contains(&k.as_str()))
        .map(|(k, v)| format!("{k}: {}", v.as_str().map(String::from).unwrap_or_else(|| v.to_string())))
        .collect();
    let mut plain = |text: String| plain(&text, &mut cut);
    Ask {
        tool: plain(tool.to_string()),
        reason: reason.map(&mut plain),
        file: file.map(&mut plain),
        body: plain(body),
        diff,
        rest: (!rest.is_empty()).then(|| plain(rest.join("\n"))),
        cut,
    }
}

/// Text as it will be run: characters that don't show, or that turn the
/// direction of what follows, are written out.
fn plain(text: &str, cut: &mut bool) -> String {
    let mut out = String::new();
    for (n, c) in text.replace("\r\n", "\n").chars().enumerate() {
        if n == MAX {
            *cut = true;
            break;
        }
        let hidden = matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{e0000}'..='\u{e007f}');
        if hidden || (c.is_control() && c != '\n' && c != '\t') {
            out.push_str(&format!("\\u{{{:x}}}", c as u32));
        } else {
            out.push(c);
        }
    }
    out
}

/// An edit by lines: what goes, what comes, and the lines around both that stay.
fn changes(old: &str, new: &str) -> String {
    // Not `lines`: a newline gone from the end is a change too.
    fn lines(text: &str) -> Vec<&str> {
        if text.is_empty() { Vec::new() } else { text.split('\n').collect() }
    }
    let (old, new) = (lines(old), lines(new));
    let head = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let tail = old[head..].iter().rev().zip(new[head..].iter().rev()).take_while(|(a, b)| a == b).count();
    let (gone, come) = (&old[head..old.len() - tail], &new[head..new.len() - tail]);
    let mark = |sign: &'static str, lines: &[&str]| lines.iter().map(|l| format!("{sign}{l}")).collect::<Vec<_>>();
    [mark(" ", &old[..head]), mark("-", gone), mark("+", come), mark(" ", &old[old.len() - tail..])].concat().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_comes_with_all_it_was_given() {
        let a = of("Bash", &json!({ "command": "npm test", "description": "Run tests", "dangerouslyDisableSandbox": true }));
        assert_eq!((a.body.as_str(), a.reason.as_deref()), ("npm test", Some("Run tests")));
        assert_eq!(a.rest.as_deref(), Some("dangerouslyDisableSandbox: true"));
        assert!(!a.diff && !a.cut);
    }

    #[test]
    fn an_edit_is_a_diff() {
        let a = of("Edit", &json!({ "file_path": "/p/a.rs", "old_string": "a\nb\nc", "new_string": "a\nX\nY\nc", "replace_all": false }));
        assert_eq!(a.file.as_deref(), Some("/p/a.rs"));
        assert_eq!(a.body, " a\n-b\n+X\n+Y\n c");
        assert!(a.diff);
        assert_eq!(changes("", "new"), "+new");
        assert_eq!(changes("a\n", "a"), " a\n-");
        assert_eq!(changes("x\nx", "x"), " x\n-x");
    }

    #[test]
    fn patches_and_gemini_edits_name_their_file() {
        let patch = "*** Begin Patch\n*** Update File: src/a.rs\n@@\n-b\n+X\n*** End Patch";
        let a = of("apply_patch", &json!({ "command": patch, "description": null }));
        assert_eq!((a.tool.as_str(), a.file.as_deref(), a.body.as_str(), a.diff, a.rest), ("Edit", Some("src/a.rs"), patch, true, None));
        let g = of_gemini(&json!({ "type": "edit", "filePath": "/p/a.rs", "fileDiff": "Index: a.rs\n--- a.rs\n+++ a.rs\n@@ -1 +1 @@\n-b\n+X" }));
        assert_eq!((g.file.as_deref(), g.body.as_str(), g.diff), (Some("/p/a.rs"), "@@ -1 +1 @@\n-b\n+X", true));
        let g = of_gemini(&json!({ "type": "exec", "command": "npm test", "rootCommand": "npm" }));
        assert_eq!((g.tool.as_str(), g.body.as_str(), g.rest), ("Shell", "npm test", None));
    }

    #[test]
    fn an_unknown_tool_lists_its_input() {
        let a = of("mcp__mail__send", &json!({ "to": "a", "cc": ["b"] }));
        assert_eq!(a.body, "");
        let rest = a.rest.unwrap();
        assert!(rest.contains("to: a") && rest.contains("cc: [\"b\"]"));
        assert_eq!(of("Tool", &Value::Null), Ask { tool: "Tool".into(), ..Ask::default() });
    }

    #[test]
    fn nothing_hides() {
        let a = of("Bash", &json!({ "command": "ls\r\n\u{202e}rm\u{1b}[8m\tx" }));
        assert_eq!(a.body, "ls\n\\u{202e}rm\\u{1b}[8m\tx");
        let a = of("Write", &json!({ "content": "x".repeat(MAX + 1) }));
        assert!(a.cut);
        assert_eq!(a.body.len(), MAX);
    }

    #[test]
    fn questions_are_left_to_the_terminal() {
        let ev = |tool: &str, input: Value| json!({ "tool_name": tool, "tool_input": input });
        assert!(!answerable(&ev("AskUserQuestion", json!({ "questions": [] }))));
        assert!(!answerable(&ev("ExitPlanMode", json!({}))));
        let plan = ev("ExitPlanMode", json!({ "plan": "1. Do it" }));
        assert!(answerable(&plan));
        assert_eq!(give_back(&plan), Some(json!({ "plan": "1. Do it" })));
        let bash = ev("Bash", json!({ "command": "ls" }));
        assert!(answerable(&bash));
        assert_eq!(give_back(&bash), None);
    }
}
