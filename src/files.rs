//! What can be done with files. Nothing here ever replaces a file that is already there.
use crate::os;
use serde::Serialize;
use std::{collections::VecDeque, fs, io, path::{Component, Path, PathBuf}, time::{Duration, Instant, UNIX_EPOCH}};

pub const PICTURES: [&str; 10] = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "tif", "tiff", "jfif"];

#[derive(Serialize, Clone, Debug)]
pub struct Item {
    pub name: String,
    pub path: PathBuf,
    pub dir: bool,
    pub size: u64,
    pub time: u64,
    /// Whether there is anything in this folder.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub full: Option<bool>,
    /// The folder it was found in.
    #[serde(skip_serializing_if = "Option::is_none", rename = "where")]
    pub place: Option<String>,
}

/// What was done, as pairs of where it was and where it is. It may have stopped halfway.
#[derive(Serialize, Default, Debug)]
pub struct Done { pub pairs: Vec<(PathBuf, PathBuf)>, pub trouble: Option<String> }

/// Something people understand.
pub fn words(error: io::Error) -> String {
    match error.kind() {
        io::ErrorKind::NotFound => "It’s gone.",
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => "You’re not allowed in there.",
        io::ErrorKind::AlreadyExists => "There is already one with that name.",
        io::ErrorKind::StorageFull => "The disk is full.",
        io::ErrorKind::InvalidInput | io::ErrorKind::InvalidFilename => "That name doesn’t work.",
        _ => "That didn’t work.",
    }.into()
}

pub fn there(path: &Path) -> bool { fs::symlink_metadata(path).is_ok() }

pub fn item(path: PathBuf, look_in: bool) -> Option<Item> {
    let own = fs::symlink_metadata(&path).ok()?;
    // A link counts as what it points to. One that points nowhere is still a thing you can throw away.
    let meta = if own.file_type().is_symlink() { fs::metadata(&path).unwrap_or(own) } else { own };
    let dir = meta.is_dir();
    Some(Item {
        name: path.file_name().map_or_else(|| path.to_string_lossy().into(), |n| n.to_string_lossy().into()),
        dir,
        size: if dir { 0 } else { meta.len() },
        time: meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs()),
        full: (dir && look_in).then(|| fs::read_dir(&path).map_or(true, |mut all| all.next().is_some())),
        place: None,
        path,
    })
}

pub fn list(path: &Path) -> io::Result<Vec<Item>> {
    let paths: Vec<_> = fs::read_dir(path)?.flatten().filter(|e| !os::hidden(e)).map(|e| e.path()).collect();
    let look_in = paths.len() < 600;
    Ok(paths.into_iter().filter_map(|p| item(p, look_in)).collect())
}

fn is_picture(path: &Path) -> bool { path.extension().is_some_and(|e| PICTURES.iter().any(|p| e.eq_ignore_ascii_case(p))) }

/// Whether anything is in there, and up to three pictures to show on the paper that sticks out.
pub fn peek(path: &Path) -> io::Result<(bool, Vec<Item>)> {
    let (mut full, mut shows) = (false, vec![]);
    for entry in fs::read_dir(path)?.flatten().take(400) {
        if os::hidden(&entry) { continue }
        full = true;
        let path = entry.path();
        if is_picture(&path) { shows.extend(item(path, false).filter(|i| !i.dir)); if shows.len() == 3 { break } }
    }
    Ok((full, shows))
}

/// How a text begins. Nothing when it isn't text after all.
pub fn lines(path: &Path) -> Option<String> {
    use io::Read;
    let mut bytes = vec![];
    fs::File::open(path).ok()?.take(1200).read_to_end(&mut bytes).ok()?;
    let text = match std::str::from_utf8(&bytes) { Ok(t) => t, Err(e) if e.error_len().is_none() => std::str::from_utf8(&bytes[..e.valid_up_to()]).ok()?, Err(_) => return None };
    let text: String = text.trim_start_matches('\u{feff}').lines().map(str::trim_end).filter(|l| !l.is_empty()).take(22).map(|l| l.chars().take(60).collect::<String>() + "\n").collect();
    (!text.is_empty() && !text.contains('\0')).then_some(text)
}

/// Without accents and capitals, the way people type when they look for something.
pub fn fold(text: &str) -> String {
    text.chars().flat_map(char::to_lowercase).filter(|c| !('\u{300}'..='\u{36f}').contains(c)).map(|c| match c {
        'à'..='å' | 'ā' | 'ă' | 'ą' => 'a', 'ç' | 'ć' | 'č' => 'c', 'è'..='ë' | 'ē' | 'ę' | 'ě' => 'e', 'ì'..='ï' | 'ī' | 'ı' => 'i',
        'ñ' | 'ń' | 'ň' => 'n', 'ò'..='ö' | 'ø' | 'ō' | 'ő' => 'o', 'ù'..='ü' | 'ū' | 'ů' | 'ű' => 'u', 'ý' | 'ÿ' => 'y', 'š' | 'ś' | 'ş' | 'ș' => 's', 'ž' | 'ź' | 'ż' => 'z', 'ğ' => 'g', 'ł' => 'l', 'ț' | 'ţ' => 't',
        c => c,
    }).collect()
}

/// Looks through everything below, the closest folders first. It stops when it is told to, or when it takes too long.
pub fn find(root: &Path, text: &str, stop: impl Fn() -> bool) -> Vec<Item> {
    let text = fold(text);
    let words: Vec<&str> = text.split_whitespace().collect();
    let (mut found, mut left, from) = (vec![], VecDeque::from([root.to_path_buf()]), Instant::now());
    while let Some(folder) = left.pop_front() {
        if stop() || from.elapsed() > Duration::from_secs(3) { break }
        let Ok(all) = fs::read_dir(&folder) else { continue };
        for entry in all.flatten() {
            if os::hidden(&entry) { continue }
            let name = fold(&entry.file_name().to_string_lossy());
            if words.iter().all(|w| name.contains(w)) {
                if let Some(mut one) = item(entry.path(), true) {
                    if folder != root { one.place = folder.file_name().map(|n| n.to_string_lossy().into()) }
                    found.push(one);
                    if found.len() == 150 { return found }
                }
            }
            // Links are not followed, so it can't walk in circles.
            if entry.file_type().is_ok_and(|t| t.is_dir()) && !["node_modules", "$RECYCLE.BIN"].contains(&&*entry.file_name().to_string_lossy()) { left.push_back(entry.path()) }
        }
    }
    found
}

/// A name nobody has yet: "Trip", "Trip 2", "Trip 3".
pub fn free(folder: &Path, name: &str, dir: bool) -> PathBuf {
    let first = folder.join(name);
    if !there(&first) { return first }
    let (stem, end) = match name.rfind('.') { Some(at) if at > 0 && !dir => name.split_at(at), _ => (name, "") };
    let (base, from) = match stem.rsplit_once(' ') { Some((b, n)) if !b.is_empty() && n.len() < 4 && n.parse::<u32>().is_ok_and(|n| n > 1) => (b, n.parse::<u32>().unwrap()), _ => (stem, 1) };
    (from + 1..).map(|n| folder.join(format!("{base} {n}{end}"))).find(|p| !there(p)).unwrap()
}

/// A name that is one name, and nothing that leads somewhere else.
pub fn named(name: &str) -> io::Result<&str> {
    let name = name.trim();
    let mut parts = Path::new(name).components();
    let one = matches!((parts.next(), parts.next()), (Some(Component::Normal(_)), None)) && !name.contains(['/', '\0']);
    let bad = cfg!(windows) && (name.contains(['\\', ':', '*', '?', '"', '<', '>', '|']) || name.ends_with('.') || name.chars().any(|c| c < ' '));
    if one && !bad && name.len() < 256 { Ok(name) } else { Err(io::ErrorKind::InvalidInput.into()) }
}

pub fn make(folder: &Path, name: &str) -> io::Result<PathBuf> {
    let path = free(folder, named(name)?, true);
    fs::create_dir(&path)?;
    Ok(path)
}

pub fn rename(path: &Path, name: &str) -> io::Result<PathBuf> {
    let to = path.parent().ok_or(io::ErrorKind::InvalidInput)?.join(named(name)?);
    if to == path { return Ok(to) }
    // On disks that don't care about capitals, "trip" is in the way of "Trip" although it is the same one.
    let same = there(&to) && os::id(&to).is_some() && os::id(&to) == os::id(path) && fold(&to.to_string_lossy()) == fold(&path.to_string_lossy());
    if same { fs::rename(path, &to)? } else { os::shift(path, &to)? }
    Ok(to)
}

/// `to` is `path`, or somewhere below it.
fn inside(path: &Path, to: &Path) -> bool {
    let (path, to) = (fs::canonicalize(path).unwrap_or_else(|_| path.into()), fs::canonicalize(to).unwrap_or_else(|_| to.into()));
    to.starts_with(path)
}
const ITSELF: &str = "It can’t go inside itself.";

pub fn move_to(paths: &[PathBuf], to: &Path) -> Done {
    let mut done = Done::default();
    for path in paths {
        if path.parent() == Some(to) { continue }
        let Some(name) = path.file_name() else { continue };
        let dir = path.is_dir();
        if dir && inside(path, to) { done.trouble = Some(ITSELF.into()); break }
        let new = free(to, &name.to_string_lossy(), dir);
        match carry(path, &new) { Ok(()) => done.pairs.push((path.clone(), new)), Err(e) => { done.trouble = Some(words(e)); break } }
    }
    done
}

pub fn copy(paths: &[PathBuf], to: &Path) -> Done {
    let mut done = Done::default();
    for path in paths {
        let Some(name) = path.file_name() else { continue };
        let dir = path.is_dir();
        if dir && inside(path, to) && path.parent() != Some(to) { done.trouble = Some(ITSELF.into()); break }
        let new = free(to, &name.to_string_lossy(), dir);
        match double(path, &new) { Ok(()) => done.pairs.push((path.clone(), new)), Err(e) => { done.trouble = Some(words(e)); break } }
    }
    done
}

/// Undoes a move: everything goes back to where it was, unless something else is there by now.
pub fn put_back(pairs: &[(PathBuf, PathBuf)]) -> Done {
    let mut done = Done::default();
    for (was, is) in pairs.iter().rev() {
        match carry(is, was) { Ok(()) => done.pairs.push((is.clone(), was.clone())), Err(e) => { done.trouble = Some(words(e)); break } }
    }
    done
}

/// Moves one thing. To another disk it is copied first, and only leaves when all of it has arrived.
fn carry(from: &Path, to: &Path) -> io::Result<()> {
    match os::shift(from, to) {
        Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {
            double(from, to)?;
            if fs::symlink_metadata(from)?.is_dir() { fs::remove_dir_all(from) } else { fs::remove_file(from) }
        }
        other => other,
    }
}

/// Copies one thing. When that fails halfway, what was made of it is taken away again.
fn double(from: &Path, to: &Path) -> io::Result<()> {
    if there(to) { return Err(io::ErrorKind::AlreadyExists.into()) }
    let done = whole(from, to);
    if done.is_err() && there(to) { let _ = if fs::symlink_metadata(to).is_ok_and(|m| m.is_dir()) { fs::remove_dir_all(to) } else { fs::remove_file(to) }; }
    done
}
fn whole(from: &Path, to: &Path) -> io::Result<()> {
    let meta = fs::symlink_metadata(from)?;
    if meta.file_type().is_symlink() { return os::link(from, to) }
    if !meta.is_dir() { return if meta.is_file() { fs::copy(from, to).map(drop) } else { Err(io::ErrorKind::Unsupported.into()) } }
    // Read before it is made, so a folder can be copied next to itself.
    let all = fs::read_dir(from)?.collect::<io::Result<Vec<_>>>()?;
    fs::create_dir(to)?;
    for entry in all { whole(&entry.path(), &to.join(entry.file_name()))? }
    let _ = fs::set_permissions(to, meta.permissions());
    Ok(())
}

pub fn trash(paths: &[PathBuf]) -> Result<(), String> { trash::delete_all(paths).map_err(|_| "That didn’t work.".into()) }

/// Takes back out of the trash what was thrown away last from each of these places.
pub fn restore(paths: &[PathBuf]) -> Result<(), String> {
    let mut all = trash::os_limited::list().map_err(|_| "That didn’t work.")?;
    all.sort_by_key(|i| -i.time_deleted);
    // Windows may leave out the ending of a file's name.
    let mut back = vec![];
    for path in paths {
        if there(path) { return Err("There is already one with that name.".into()) }
        let at = all.iter().position(|i| i.original_path() == *path).or_else(|| all.iter().position(|i| cfg!(windows) && Some(&*i.original_parent) == path.parent() && Some(&*i.name) == path.file_stem()));
        back.push(all.remove(at.ok_or("It’s gone.")?));
    }
    trash::os_limited::restore_all(back).map_err(|_| "That didn’t work.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn put(path: PathBuf, text: &str) -> PathBuf { fs::create_dir_all(path.parent().unwrap()).unwrap(); fs::write(&path, text).unwrap(); path }
    fn read(path: impl AsRef<Path>) -> String { fs::read_to_string(path).unwrap() }

    #[test]
    fn names_that_are_free() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        let name = |n: &str, dir| free(d, n, dir).file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(name("Trip", true), "Trip");
        fs::create_dir(d.join("Trip")).unwrap(); assert_eq!(name("Trip", true), "Trip 2");
        fs::create_dir(d.join("Trip 2")).unwrap(); assert_eq!(name("Trip", true), "Trip 3"); assert_eq!(name("Trip 2", true), "Trip 3");
        put(d.join("a.tar.gz"), ""); assert_eq!(name("a.tar.gz", false), "a.tar 2.gz");
        put(d.join(".env"), ""); assert_eq!(name(".env", false), ".env 2");
        fs::create_dir(d.join("v1.5")).unwrap(); assert_eq!(name("v1.5", true), "v1.5 2");
        fs::create_dir(d.join("Year 2026")).unwrap(); assert_eq!(name("Year 2026", true), "Year 2026 2");
    }
    #[test]
    fn names_that_work() {
        for bad in ["", "  ", ".", "..", "a/b", "/a", "../a", "a\0b"] { assert!(named(bad).is_err(), "{bad:?}") }
        for good in ["a", " a ", "Férias 🏖️", "a.b", ".a", "a..b"] { assert_eq!(named(good).unwrap(), good.trim()) }
    }
    #[test]
    fn moving_never_replaces() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        let a = put(d.join("a/x.txt"), "one"); put(d.join("b/x.txt"), "two");
        let done = move_to(&[a.clone()], &d.join("b"));
        assert_eq!((read(d.join("b/x.txt")), read(d.join("b/x 2.txt")), there(&a)), ("two".into(), "one".into(), false));
        put(a.clone(), "new"); assert!(put_back(&done.pairs).trouble.is_some()); assert_eq!((read(&a), read(d.join("b/x 2.txt"))), ("new".into(), "one".into()));
        fs::remove_file(&a).unwrap(); assert!(put_back(&done.pairs).trouble.is_none()); assert_eq!(read(&a), "one");
        assert!(rename(&d.join("b/x.txt"), "../a/x.txt").is_err());
        put(d.join("b/y.txt"), "three"); assert_eq!(rename(&d.join("b/x.txt"), "y.txt").unwrap_err().kind(), io::ErrorKind::AlreadyExists); assert_eq!(read(d.join("b/y.txt")), "three");
        assert!(rename(&d.join("b/x.txt"), "X.txt").is_ok());
    }
    #[test]
    fn not_into_itself() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        put(d.join("a/b/x"), "1");
        assert_eq!(move_to(&[d.join("a")], &d.join("a/b")).trouble.unwrap(), ITSELF); assert_eq!(move_to(&[d.join("a")], &d.join("a")).trouble.unwrap(), ITSELF);
        assert_eq!(copy(&[d.join("a")], &d.join("a/b")).trouble.unwrap(), ITSELF); assert_eq!(read(d.join("a/b/x")), "1");
        fs::create_dir(d.join("ab")).unwrap(); assert!(move_to(&[d.join("a")], &d.join("ab")).trouble.is_none()); assert_eq!(read(d.join("ab/a/b/x")), "1");
    }
    #[test]
    fn copies_everything() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        put(d.join("a/b/x"), "1"); put(d.join("a/y"), "2");
        #[cfg(unix)] std::os::unix::fs::symlink("nowhere", d.join("a/link")).unwrap();
        assert!(copy(&[d.join("a")], d).trouble.is_none());
        assert_eq!((read(d.join("a 2/b/x")), read(d.join("a 2/y")), read(d.join("a/y"))), ("1".into(), "2".into(), "2".into()));
        #[cfg(unix)] assert_eq!(fs::read_link(d.join("a 2/link")).unwrap(), Path::new("nowhere"));
    }
    #[test]
    #[cfg(target_os = "linux")]
    fn to_another_disk() {
        let (d, e) = (tempfile::tempdir_in(".").unwrap(), tempfile::tempdir_in("/dev/shm").unwrap());
        put(d.path().join("a/b/x"), "1");
        let done = move_to(&[d.path().join("a")], e.path());
        assert!(done.trouble.is_none(), "{done:?}"); assert_eq!(read(e.path().join("a/b/x")), "1"); assert!(!there(&d.path().join("a")));
    }
    #[test]
    fn finds_without_accents() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        put(d.join("Viagens/Férias de Verão.txt"), ""); put(d.join("ferias.md"), ""); put(d.join("x/y/z.txt"), "");
        let names = |t: &str| find(d, t, || false).into_iter().map(|i| (i.name, i.place)).collect::<Vec<_>>();
        assert_eq!(names("FERIAS"), [("ferias.md".into(), None), ("Férias de Verão.txt".into(), Some("Viagens".into()))]);
        assert_eq!(names("verao ferias").len(), 1); assert!(names("nope").is_empty()); assert!(find(d, "z", || true).is_empty());
    }
    #[test]
    fn reads_how_a_file_begins() {
        let folder = tempfile::tempdir().unwrap();
        let file = |name: &str, bytes: &[u8]| { let path = folder.path().join(name); fs::write(&path, bytes).unwrap(); lines(&path) };
        assert_eq!(file("a.txt", "One\n\n  Dois é\n".as_bytes()).as_deref(), Some("One\n  Dois é\n"));
        assert!(file("b.txt", b"").is_none() && file("c.txt", &[0, 159, 146, 150]).is_none());
        assert_eq!(file("long.txt", "é".repeat(5000).as_bytes()).unwrap().trim_end().chars().count(), 60);
        assert!(lines(&folder.path().join("nowhere")).is_none());
    }
    #[test]
    fn peeks() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        fs::create_dir(d.join("e")).unwrap(); assert!(!peek(&d.join("e")).unwrap().0);
        for n in ["1.JPG", "2.png", "3.gif", "4.webp", "n.txt"] { put(d.join("f").join(n), ""); }
        let (full, shows) = peek(&d.join("f")).unwrap(); assert!(full && shows.len() == 3);
    }
}
