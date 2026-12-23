use crate::looks::Look;
use gtk::{gdk, glib};
use std::{ffi::CString, fs, io, os::unix::{ffi::OsStrExt, fs::MetadataExt}, path::{Path, PathBuf}, process::{Command, Stdio}, time::UNIX_EPOCH};
use tauri::{AppHandle, WebviewWindow};

pub fn prepare() {}
pub fn ready(_: &WebviewWindow) {}
pub fn hidden(entry: &fs::DirEntry) -> bool { entry.file_name().as_bytes().starts_with(b".") }

/// Knows a folder again after it was moved. The number alone is given to another one later, so its birthday is in there too.
pub fn id(path: &Path) -> Option<String> {
    let meta = fs::symlink_metadata(path).ok()?;
    let born = meta.created().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
    Some(format!("{}:{}:{born}", meta.dev(), meta.ino()))
}

/// Moves, but never onto something that is there.
pub fn shift(from: &Path, to: &Path) -> io::Result<()> {
    let c = |p: &Path| CString::new(p.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput));
    let (a, b) = (c(from)?, c(to)?);
    if unsafe { libc::renameat2(libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, b.as_ptr(), libc::RENAME_NOREPLACE) } == 0 { return Ok(()) }
    let error = io::Error::last_os_error();
    // Some disks don't know this way of asking.
    if !matches!(error.raw_os_error(), Some(libc::EINVAL | libc::ENOSYS)) { return Err(error) }
    if crate::files::there(to) { return Err(io::ErrorKind::AlreadyExists.into()) }
    fs::rename(from, to)
}
pub fn link(from: &Path, to: &Path) -> io::Result<()> { std::os::unix::fs::symlink(fs::read_link(from)?, to) }

fn language() -> String { ["LC_ALL", "LC_MESSAGES", "LANG"].iter().find_map(|v| std::env::var(v).ok().filter(|v| !v.is_empty())).unwrap_or_default() }
pub fn portuguese() -> bool { language().to_lowercase().starts_with("pt") }

/// Disks you plugged in, and the computer itself.
pub fn drives(portuguese: bool) -> Vec<(String, PathBuf, bool)> {
    let mounts = fs::read_to_string("/proc/self/mounts").unwrap_or_default();
    let mut all: Vec<_> = mounts.lines().filter_map(|l| l.split(' ').nth(1)).map(|p| p.replace("\\040", " ").replace("\\011", "\t").replace("\\134", "\\"))
        .filter(|p| ["/media/", "/run/media/", "/mnt/"].iter().any(|at| p.starts_with(at))).map(PathBuf::from)
        .map(|p| (p.file_name().unwrap_or_default().to_string_lossy().into_owned(), p, true)).collect();
    all.push(((if portuguese { "Computador" } else { "Computer" }).into(), "/".into(), false));
    all
}

fn quiet(program: &str) -> Command { let mut c = Command::new(program); c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()); c }
pub fn open(path: &Path) -> Result<(), String> {
    let mut child = quiet("xdg-open").arg(path).spawn().map_err(|_| "That didn’t work.")?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// Shows it in the other file managers too.
pub fn wear(folder: &Path, look: &Look, png: &[u8], keep: &Path) -> io::Result<()> {
    let mut gio = quiet("gio");
    gio.arg("set");
    if look.icon.is_none() && look.color.is_none() { gio.args(["-t", "unset"]).arg(folder).arg("metadata::custom-icon"); }
    else {
        let file = keep.with_extension("png");
        fs::write(&file, png)?;
        gio.arg(folder).arg("metadata::custom-icon").arg(glib::filename_to_uri(&file, None).map_err(io::Error::other)?.as_str());
    }
    gio.status().map(drop)
}

// ---------- the clipboard ----------

const OWN: &str = "x-special/gnome-copied-files";
fn on_main<T: Send + 'static>(app: &AppHandle, go: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let (tell, hear) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || { let _ = tell.send(go()); }).ok()?;
    hear.recv_timeout(std::time::Duration::from_secs(3)).ok()
}
pub fn hold(app: &AppHandle, cut: bool, paths: Vec<PathBuf>) {
    on_main(app, move || {
        let uris: Vec<String> = paths.iter().filter_map(|p| glib::filename_to_uri(p, None).ok()).map(Into::into).collect();
        let targets = [gtk::TargetEntry::new(OWN, gtk::TargetFlags::empty(), 0), gtk::TargetEntry::new("text/uri-list", gtk::TargetFlags::empty(), 1)];
        gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD).set_with_data(&targets, move |_, data, which| {
            let text = if which == 0 { format!("{}\n{}", if cut { "cut" } else { "copy" }, uris.join("\n")) } else { uris.iter().map(|u| format!("{u}\r\n")).collect() };
            data.set(&data.target(), 8, text.as_bytes());
        });
    });
}
pub fn held(app: &AppHandle) -> (bool, Vec<PathBuf>) {
    on_main(app, || {
        let board = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD);
        let read = |what| board.wait_for_contents(&gdk::Atom::intern(what)).map(|d| String::from_utf8_lossy(&d.data()).into_owned()).filter(|t| !t.is_empty());
        let text = read(OWN).or_else(|| read("text/uri-list")).unwrap_or_default();
        (text.starts_with("cut"), text.lines().filter_map(|l| glib::filename_from_uri(l.trim()).ok().map(|(p, _)| p)).collect())
    }).unwrap_or_default()
}
