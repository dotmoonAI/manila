use std::{fs, io, os::windows::{ffi::{OsStrExt, OsStringExt}, fs::MetadataExt}, path::{Path, PathBuf}, time::UNIX_EPOCH};
use tauri::{AppHandle, WebviewWindow};
use windows::{core::{w, HSTRING, PCWSTR}, Win32::{
    Foundation::*, Globalization::GetUserDefaultUILanguage, Security::Cryptography::*, Storage::FileSystem::*,
    System::{Com::*, DataExchange::*, Memory::*, Ole::{CF_HDROP, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_MOVE}, WindowsProgramming::WritePrivateProfileStringW},
    UI::{Shell::*, WindowsAndMessaging::SW_SHOWNORMAL},
}};

pub fn prepare() {}
pub fn ready(_: &WebviewWindow) {}
fn wide(path: &Path) -> HSTRING { HSTRING::from(path.as_os_str()) }

pub fn hide(path: &Path) { let _ = unsafe { SetFileAttributesW(&wide(path), FILE_ATTRIBUTE_HIDDEN) }; }
pub fn hidden(entry: &fs::DirEntry) -> bool {
    entry.file_name().encode_wide().next() == Some('.' as u16) || entry.metadata().is_ok_and(|m| m.file_attributes() & (FILE_ATTRIBUTE_HIDDEN.0 | FILE_ATTRIBUTE_SYSTEM.0) != 0)
}

/// Knows a folder again after it was moved.
pub fn id(path: &Path) -> Option<String> {
    // Asking another computer for every folder would be slow.
    if path.as_os_str().encode_wide().take(2).eq([b'\\' as u16; 2]) { return None }
    let born = fs::symlink_metadata(path).ok()?.created().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
    unsafe {
        let file = CreateFileW(&wide(path), 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, None, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, None).ok()?;
        let mut about = BY_HANDLE_FILE_INFORMATION::default();
        let asked = GetFileInformationByHandle(file, &mut about);
        let _ = CloseHandle(file);
        asked.ok()?;
        Some(format!("{}:{}:{}:{born}", about.dwVolumeSerialNumber, about.nFileIndexHigh, about.nFileIndexLow))
    }
}

/// Moves, but never onto something that is there.
pub fn shift(from: &Path, to: &Path) -> io::Result<()> {
    unsafe { MoveFileExW(&wide(from), &wide(to), MOVE_FILE_FLAGS(0)) }.map_err(|e| io::Error::from_raw_os_error(e.code().0 & 0xffff))
}
pub fn link(from: &Path, to: &Path) -> io::Result<()> {
    let at = fs::read_link(from)?;
    if from.is_dir() { std::os::windows::fs::symlink_dir(at, to) } else { std::os::windows::fs::symlink_file(at, to) }
}

pub fn portuguese() -> bool { (unsafe { GetUserDefaultUILanguage() }) & 0x3ff == 0x16 }

pub fn drives(portuguese: bool) -> Vec<(String, PathBuf, bool)> {
    let there = unsafe { GetLogicalDrives() };
    (0..26u8).filter(|n| there >> n & 1 == 1).filter_map(|n| {
        let letter = (b'A' + n) as char;
        let path = format!("{letter}:\\");
        let kind = unsafe { GetDriveTypeW(&HSTRING::from(&path)) };
        // Nothing in the slot.
        if kind < 2 { return None }
        let mut name = [0u16; 261];
        // A disk on another computer may take long to answer.
        let named = kind != 4 && unsafe { GetVolumeInformationW(&HSTRING::from(&path), Some(&mut name), None, None, None, None) }.is_ok();
        if !named && kind != 4 { return None }
        let label = String::from_utf16_lossy(&name[..name.iter().position(|c| *c == 0).unwrap_or(0)]);
        let disk = if portuguese { "Disco" } else { "Disk" };
        Some((if label.is_empty() { format!("{disk} {letter}") } else { format!("{label} {letter}") }, path.into(), kind == 2))
    }).collect()
}

pub fn browse(link: &str) -> Result<(), String> {
    let went = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(link), None, None, SW_SHOWNORMAL) };
    if went.0 as usize > 32 { Ok(()) } else { Err("That didn’t work.".into()) }
}
/// Locked by Windows, so that only this account on this computer can open it.
pub fn seal(data: &[u8]) -> Option<Vec<u8>> { locked(data, true) }
pub fn unseal(data: &[u8]) -> Option<Vec<u8>> { locked(data, false) }
fn locked(data: &[u8], seal: bool) -> Option<Vec<u8>> {
    let from = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut to = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if seal { CryptProtectData(&from, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut to).ok()? } else { CryptUnprotectData(&from, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut to).ok()? }
        let out = std::slice::from_raw_parts(to.pbData, to.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(to.pbData as *mut _)));
        Some(out)
    }
}

pub fn open(path: &Path) -> Result<(), String> {
    // Some programs that open files want this on the thread that asks them.
    let path = path.to_path_buf();
    std::thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let folder = path.parent().map(wide).unwrap_or_default();
        let went = ShellExecuteW(None, w!("open"), &wide(&path), None, &folder, SW_SHOWNORMAL);
        // Nothing opens this kind of file yet, so Windows asks with what.
        if went.0 as usize == SE_ERR_NOASSOC as usize { ShellExecuteW(None, w!("openas"), &wide(&path), None, &folder, SW_SHOWNORMAL).0 as usize > 32 } else { went.0 as usize > 32 }
    }).join().ok().filter(|ok| *ok).map(drop).ok_or_else(|| "That didn’t work.".into())
}

/// Here the folder itself says what it wears, so it keeps it when it is moved.
pub const FORGETS: bool = false;
pub fn draw(png: &[u8], file: &Path) -> io::Result<()> {
    let file = file.with_extension("ico");
    if file.exists() { return Ok(()) }
    let picture = image::load_from_memory(png).map_err(io::Error::other)?;
    let frames = [256u32, 64, 48, 32, 16].map(|s| image::codecs::ico::IcoFrame::as_png(&picture.resize_exact(s, s, image::imageops::FilterType::Lanczos3).to_rgba8(), s, s, image::ExtendedColorType::Rgba8)).into_iter().collect::<Result<Vec<_>, _>>().map_err(io::Error::other)?;
    image::codecs::ico::IcoEncoder::new(fs::File::create(&file)?).encode_images(&frames).map_err(io::Error::other)
}
/// Shows it on the desktop and in the Explorer too. What else is in the folder's desktop.ini stays.
pub fn wear(folder: &Path, icon: Option<&Path>) -> io::Result<()> {
    let ini = folder.join("desktop.ini");
    if !ini.exists() {
        if icon.is_none() { return Ok(()) }
        // With this at the start Windows writes the file in a way that knows every letter.
        fs::write(&ini, [0xff, 0xfe])?;
    }
    let value = icon.map(|i| HSTRING::from(format!("{},0", i.with_extension("ico").display())));
    unsafe {
        let _ = SetFileAttributesW(&wide(&ini), FILE_ATTRIBUTE_NORMAL);
        let wrote = WritePrivateProfileStringW(w!(".ShellClassInfo"), w!("IconResource"), value.as_ref().map_or(PCWSTR::null(), |v| PCWSTR(v.as_ptr())), &wide(&ini));
        let _ = SetFileAttributesW(&wide(&ini), FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM);
        wrote.map_err(|e| io::Error::from_raw_os_error(e.code().0 & 0xffff))?;
        // Windows only reads the file in folders that carry this mark. It doesn't stop anybody from writing in them.
        let marks = GetFileAttributesW(&wide(folder));
        if marks != INVALID_FILE_ATTRIBUTES { let _ = SetFileAttributesW(&wide(folder), FILE_FLAGS_AND_ATTRIBUTES(marks) | FILE_ATTRIBUTE_READONLY); }
        let path = wide(folder);
        SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW, Some(path.as_ptr().cast()), None);
    }
    Ok(())
}

/// Hands things to whatever is under the mouse outside of the window. This only comes back when they are let go.
pub fn pull(window: &WebviewWindow, paths: Vec<PathBuf>, _: Option<Vec<u8>>, done: impl Fn() + 'static) {
    unsafe {
        let ids: Vec<_> = paths.iter().map(|p| ILCreateFromPathW(&wide(p)) as *const Common::ITEMIDLIST).filter(|id| !id.is_null()).collect();
        // Windows draws them under the mouse by itself, with the look they have.
        let go = || -> windows::core::Result<DROPEFFECT> {
            let things: IDataObject = SHCreateShellItemArrayFromIDLists(&ids)?.BindToHandler(None, &BHID_DataObject)?;
            SHDoDragDrop(window.hwnd().ok().map(|h| HWND(h.0)), &things, None, DROPEFFECT_COPY | DROPEFFECT_MOVE | DROPEFFECT_LINK)
        };
        let _ = go();
        for id in ids { ILFree(Some(id)); }
    }
    done();
}

// ---------- the clipboard ----------

struct Board;
impl Board {
    fn open() -> Option<Self> {
        for _ in 0..20 { if unsafe { OpenClipboard(None) }.is_ok() { return Some(Self) } std::thread::sleep(std::time::Duration::from_millis(10)); }
        None
    }
}
impl Drop for Board { fn drop(&mut self) { let _ = unsafe { CloseClipboard() }; } }
fn effect() -> u32 { unsafe { RegisterClipboardFormatW(w!("Preferred DropEffect")) } }
unsafe fn give(kind: u32, bytes: &[u8]) -> Option<()> {
    let room = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).ok()?;
    let at = GlobalLock(room);
    if at.is_null() { return None }
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), at.cast(), bytes.len());
    let _ = GlobalUnlock(room);
    SetClipboardData(kind, Some(HANDLE(room.0))).ok().map(drop)
}
pub fn hold(_: &AppHandle, cut: bool, paths: Vec<PathBuf>) {
    // How the list of files begins: where the names start, a place nobody uses, and that the letters are wide.
    let mut bytes: Vec<u8> = [20u32, 0, 0, 0, 1].iter().flat_map(|n| n.to_le_bytes()).collect();
    for path in &paths { bytes.extend(path.as_os_str().encode_wide().chain([0]).flat_map(u16::to_le_bytes)); }
    bytes.extend([0, 0]);
    let Some(_board) = Board::open() else { return };
    unsafe {
        if EmptyClipboard().is_err() || paths.is_empty() { return }
        give(CF_HDROP.0 as u32, &bytes);
        give(effect(), &(if cut { DROPEFFECT_MOVE } else { DROPEFFECT_COPY }).0.to_le_bytes());
    }
}
pub fn held(_: &AppHandle) -> (bool, Vec<PathBuf>) {
    let Some(_board) = Board::open() else { return Default::default() };
    unsafe {
        let Ok(list) = GetClipboardData(CF_HDROP.0 as u32) else { return Default::default() };
        let list = HDROP(list.0);
        let paths = (0..DragQueryFileW(list, u32::MAX, None)).map(|n| {
            let mut name = vec![0u16; DragQueryFileW(list, n, None) as usize + 1];
            let long = DragQueryFileW(list, n, Some(&mut name)) as usize;
            PathBuf::from(std::ffi::OsString::from_wide(&name[..long]))
        }).collect();
        let cut = GetClipboardData(effect()).ok().is_some_and(|h| {
            let room = HGLOBAL(h.0);
            let at = GlobalLock(room) as *const u32;
            let cut = !at.is_null() && GlobalSize(room) >= 4 && at.read_unaligned() & DROPEFFECT_MOVE.0 != 0;
            let _ = GlobalUnlock(room);
            cut
        });
        (cut, paths)
    }
}
