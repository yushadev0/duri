//! Files (and links) dropped on the island.
//!
//! The webview can't take the drop itself: the window under the pointer is
//! WebView2's render window, which lives in the msedgewebview2 process, and
//! the drop target wry registers in our process never hears about the drag
//! (tested with a real OLE drag: no events, effect None). So Duri keeps its
//! own tiny window: native, in this process, invisible (alpha 1 of 255, the
//! lowest that still takes the pointer) and hidden by default. While a drag
//! is over the island, the hit-test thread puts it right over the island
//! (`place`), and its `IDropTarget` reports to the UI as `island://drag`:
//! `{ kind: "enter", paths, link, x }`, `{ kind: "over", x }`,
//! `{ kind: "leave" }`, `{ kind: "drop", paths, link, x }`, `x` being the
//! pointer's, from the left of the island's window, in logical pixels. A drag carries either files (`paths`) or
//! a web link dragged from a browser (`link`, for Video); which of the two
//! are taken right now is set by [`accept`].

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum DragEvent {
    Enter { paths: Vec<String>, link: Option<String>, x: f64 },
    Over { x: f64 },
    Leave,
    Drop { paths: Vec<String>, link: Option<String>, x: f64 },
}

/// What a drag carries.
#[derive(Debug, Clone, PartialEq)]
pub enum Payload {
    Files(Vec<String>),
    Link(String),
}

impl Payload {
    #[cfg_attr(not(windows), allow(dead_code))]
    fn into_event(self, dropped: bool, x: f64) -> DragEvent {
        let (paths, link) = match self {
            Payload::Files(paths) => (paths, None),
            Payload::Link(link) => (Vec::new(), Some(link)),
        };
        if dropped { DragEvent::Drop { paths, link, x } } else { DragEvent::Enter { paths, link, x } }
    }
}

static TAKE_FILES: AtomicBool = AtomicBool::new(false);
static TAKE_LINKS: AtomicBool = AtomicBool::new(false);

/// Which drags the island takes (an app for files, an app for links).
pub fn accept(files: bool, links: bool) {
    TAKE_FILES.store(files, Ordering::SeqCst);
    TAKE_LINKS.store(links, Ordering::SeqCst);
}

#[cfg_attr(not(windows), allow(dead_code))]
fn wanted(payload: Option<Payload>) -> Option<Payload> {
    match payload? {
        p @ Payload::Files(_) if TAKE_FILES.load(Ordering::SeqCst) => Some(p),
        p @ Payload::Link(_) if TAKE_LINKS.load(Ordering::SeqCst) => Some(p),
        _ => None,
    }
}

fn emit(app: &AppHandle, event: DragEvent) {
    let _ = app.emit_to(crate::island_window::LABEL, "island://drag", event);
}

/// Physical screen rectangle `(x, y, w, h)` of the catcher, or `None` to hide it.
pub type Placement = Option<(i32, i32, i32, i32)>;

#[cfg(windows)]
mod imp {
    use super::{emit, wanted, DragEvent, Payload, Placement};
    use std::cell::Cell;
    use std::sync::atomic::{AtomicIsize, Ordering};
    use tauri::{AppHandle, Manager};
    use windows::core::{implement, w, Ref, Result};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINTL, WPARAM};
    use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::System::Ole::{
        IDropTarget, IDropTarget_Impl, OleInitialize, RegisterDragDrop, ReleaseStgMedium, CF_HDROP, CF_UNICODETEXT,
        DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE,
    };
    use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW, SetLayeredWindowAttributes,
        SetWindowPos, TranslateMessage, HWND_TOPMOST, LWA_ALPHA, MSG, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TOPMOST, WS_POPUP,
    };

    static HWND_RAW: AtomicIsize = AtomicIsize::new(0);

    fn format(cf: u16) -> FORMATETC {
        FORMATETC {
            cfFormat: cf,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        }
    }

    /// Files in a drag, else a web link (browsers offer
    /// "UniformResourceLocatorW" for a dragged link, plain text for a
    /// dragged address).
    fn payload(data: Ref<'_, IDataObject>) -> Option<Payload> {
        let data = data.as_ref()?;
        if let Some(paths) = paths(data) {
            return Some(Payload::Files(paths));
        }
        let url_format = unsafe { RegisterClipboardFormatW(w!("UniformResourceLocatorW")) } as u16;
        [url_format, CF_UNICODETEXT.0]
            .into_iter()
            .filter(|cf| *cf != 0)
            .find_map(|cf| text(data, cf).and_then(|t| crate::apps::video::ytdlp::as_link(&t)))
            .map(Payload::Link)
    }

    /// UTF-16 text in clipboard format `cf`, up to its first NUL.
    fn text(data: &IDataObject, cf: u16) -> Option<String> {
        unsafe {
            let mut medium = data.GetData(&format(cf)).ok()?;
            let global = medium.u.hGlobal;
            let units = GlobalSize(global) / 2;
            let ptr = GlobalLock(global) as *const u16;
            let out = (!ptr.is_null()).then(|| {
                let units = std::slice::from_raw_parts(ptr, units.min(8192));
                let end = units.iter().position(|u| *u == 0).unwrap_or(units.len());
                String::from_utf16_lossy(&units[..end])
            });
            let _ = GlobalUnlock(global);
            ReleaseStgMedium(&mut medium);
            out
        }
    }

    /// File paths in a drag, or `None` when it carries no files.
    fn paths(data: &IDataObject) -> Option<Vec<String>> {
        unsafe {
            let mut medium = data.GetData(&format(CF_HDROP.0)).ok()?;
            let hdrop = HDROP(medium.u.hGlobal.0 as _);
            let count = DragQueryFileW(hdrop, u32::MAX, None);
            let mut out = Vec::with_capacity(count as usize);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None) as usize;
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(hdrop, i, Some(&mut buf));
                out.push(String::from_utf16_lossy(&buf[..len]));
            }
            ReleaseStgMedium(&mut medium);
            (!out.is_empty()).then_some(out)
        }
    }

    #[implement(IDropTarget)]
    struct Target {
        app: AppHandle,
        /// The effect for the drag in progress (none when it isn't taken).
        effect: Cell<DROPEFFECT>,
        /// The island window's left edge and scale, as the drag came in.
        window: Cell<(f64, f64)>,
        /// The last `x` told to the UI.
        told: Cell<f64>,
    }

    impl Target {
        fn x(&self, pt: &POINTL) -> f64 {
            let (left, scale) = self.window.get();
            (f64::from(pt.x) - left) / scale
        }
    }

    /// Files are copied; a link is linked (browsers offer copy and link).
    fn effect_for(p: &Payload) -> DROPEFFECT {
        match p {
            Payload::Files(_) => DROPEFFECT_COPY,
            Payload::Link(_) => DROPEFFECT_LINK,
        }
    }

    /// `wanted` if the source allows it, else whichever of copy and link it does.
    fn pick(allowed: DROPEFFECT, wanted: DROPEFFECT) -> DROPEFFECT {
        if wanted == DROPEFFECT_NONE || (allowed & wanted) == wanted {
            wanted
        } else if (allowed & DROPEFFECT_COPY) == DROPEFFECT_COPY {
            DROPEFFECT_COPY
        } else {
            allowed & DROPEFFECT_LINK
        }
    }

    impl IDropTarget_Impl for Target_Impl {
        fn DragEnter(
            &self,
            data: Ref<'_, IDataObject>,
            _keys: MODIFIERKEYS_FLAGS,
            pt: &POINTL,
            effect: *mut DROPEFFECT,
        ) -> Result<()> {
            if let Some(win) = self.app.get_webview_window(crate::island_window::LABEL) {
                let left = win.outer_position().map_or(0.0, |p| f64::from(p.x));
                self.window.set((left, win.scale_factor().unwrap_or(1.0)));
            }
            let found = wanted(payload(data));
            let e = found.as_ref().map_or(DROPEFFECT_NONE, effect_for);
            self.effect.set(e);
            unsafe { *effect = pick(*effect, e) };
            if let Some(p) = found {
                emit(&self.app, p.into_event(false, self.x(pt)));
            }
            Ok(())
        }

        fn DragOver(&self, _keys: MODIFIERKEYS_FLAGS, pt: &POINTL, effect: *mut DROPEFFECT) -> Result<()> {
            let x = self.x(pt);
            if self.effect.get() == DROPEFFECT_COPY && (x - self.told.get()).abs() >= 4.0 {
                self.told.set(x);
                emit(&self.app, DragEvent::Over { x });
            }
            unsafe { *effect = pick(*effect, self.effect.get()) };
            Ok(())
        }

        fn DragLeave(&self) -> Result<()> {
            if self.effect.replace(DROPEFFECT_NONE) != DROPEFFECT_NONE {
                emit(&self.app, DragEvent::Leave);
            }
            Ok(())
        }

        fn Drop(
            &self,
            data: Ref<'_, IDataObject>,
            _keys: MODIFIERKEYS_FLAGS,
            pt: &POINTL,
            effect: *mut DROPEFFECT,
        ) -> Result<()> {
            self.effect.set(DROPEFFECT_NONE);
            match wanted(payload(data)) {
                Some(p) => {
                    unsafe { *effect = pick(*effect, effect_for(&p)) };
                    emit(&self.app, p.into_event(true, self.x(pt)));
                }
                None => unsafe { *effect = DROPEFFECT_NONE },
            }
            place(None);
            Ok(())
        }
    }

    unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    pub fn spawn(app: AppHandle) {
        std::thread::Builder::new()
            .name("duri-drop".into())
            .spawn(move || unsafe {
                // OLE drag and drop needs a single-threaded apartment.
                if OleInitialize(None).is_err() {
                    log::error!("drop catcher: OleInitialize failed");
                    return;
                }
                let instance = GetModuleHandleW(None).unwrap_or_default();
                let class = WNDCLASSW {
                    lpfnWndProc: Some(wndproc),
                    hInstance: instance.into(),
                    lpszClassName: w!("DuriDropCatcher"),
                    ..Default::default()
                };
                RegisterClassW(&class);
                let Ok(hwnd) = CreateWindowExW(
                    WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE,
                    w!("DuriDropCatcher"),
                    w!("Duri"),
                    WS_POPUP,
                    0,
                    0,
                    1,
                    1,
                    None,
                    None,
                    Some(instance.into()),
                    None,
                ) else {
                    log::error!("drop catcher window could not be created");
                    return;
                };
                // Alpha 0 would let the pointer (and the drag) through.
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 1, LWA_ALPHA);
                let target: IDropTarget = Target { app, effect: Cell::new(DROPEFFECT_NONE), window: Cell::new((0.0, 1.0)), told: Cell::new(0.0) }.into();
                if RegisterDragDrop(hwnd, &target).is_err() {
                    log::error!("drop catcher: RegisterDragDrop failed");
                    return;
                }
                HWND_RAW.store(hwnd.0 as isize, Ordering::SeqCst);
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            })
            .expect("failed to spawn drop catcher thread");
    }

    /// Puts the catcher over the island, or hides it. Cheap to call often:
    /// the caller only calls it when the placement changes.
    pub fn place(at: Placement) {
        let raw = HWND_RAW.load(Ordering::SeqCst);
        if raw == 0 {
            return;
        }
        let hwnd = HWND(raw as _);
        unsafe {
            let _ = match at {
                Some((x, y, w, h)) => {
                    SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW)
                }
                None => SetWindowPos(
                    hwnd,
                    None,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOACTIVATE | SWP_HIDEWINDOW | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
                ),
            };
        }
    }
}

#[cfg(windows)]
pub use imp::{place, spawn};

#[cfg(not(windows))]
pub fn spawn(_app: AppHandle) {}

#[cfg(not(windows))]
pub fn place(_at: Placement) {}
