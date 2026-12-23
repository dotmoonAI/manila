//! What people put on their folders: an icon and a color. They stay with the folder when it moves.
use crate::os;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::{Path, PathBuf}};

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Look {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<[f64; 3]>,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Own { #[serde(flatten)] look: Look, id: Option<String>, /** The picture of it that the system shows. */ #[serde(default, skip_serializing_if = "Option::is_none")] drawn: Option<String> }
/// A folder, and the picture it wears.
pub type Worn = (PathBuf, Option<String>);

pub struct Looks { file: PathBuf, all: HashMap<PathBuf, Own>, /** Moved by another program since you last asked. */ pub moved: Vec<Worn> }

impl Looks {
    pub fn open(file: PathBuf) -> Self {
        let all = match fs::read(&file) {
            // One that can't be read is kept aside, so nobody's colors are written over.
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| { let _ = fs::rename(&file, file.with_extension("broken")); HashMap::new() }),
            Err(_) => HashMap::new(),
        };
        Self { file, all, moved: vec![] }
    }
    fn save(&self) {
        let new = self.file.with_extension("new");
        if serde_json::to_vec(&self.all).is_ok_and(|b| fs::write(&new, b).is_ok()) { let _ = fs::rename(new, &self.file); }
    }
    pub fn set(&mut self, path: &Path, look: Look, drawn: Option<String>) {
        self.all.insert(path.into(), Own { look, id: os::id(path), drawn });
        self.save();
    }
    /// The look of the folder that is at this path now. A folder that was moved by another program is known by its id.
    pub fn get(&mut self, path: &Path) -> Option<Look> {
        if self.all.is_empty() { return None }
        let id = os::id(path);
        if let Some(own) = self.all.get(path) { if own.id.is_none() || id.is_none() || own.id == id { return Some(own.look.clone()) } }
        id.as_ref()?;
        let was = self.all.iter().find(|(_, own)| own.id == id).map(|(p, _)| p.clone())?;
        let own = self.all.remove(&was)?;
        let look = own.look.clone();
        self.moved.push((path.into(), own.drawn.clone()));
        self.all.insert(path.into(), own);
        self.save();
        Some(look)
    }
    /// Everything at these places and in them that wears something.
    pub fn worn(&self, paths: &[PathBuf]) -> Vec<Worn> { self.all.iter().filter(|(p, _)| paths.iter().any(|at| p.starts_with(at))).map(|(p, own)| (p.clone(), own.drawn.clone())).collect() }
    /// Something went from one place to another, with everything in it.
    pub fn follow(&mut self, pairs: &[(PathBuf, PathBuf)], stays: bool) -> Vec<Worn> {
        let mut new = vec![];
        for (from, to) in pairs {
            for (path, own) in &self.all { if let Ok(rest) = path.strip_prefix(from) { new.push((path.clone(), if rest.as_os_str().is_empty() { to.clone() } else { to.join(rest) }, own.look.clone(), own.drawn.clone())) } }
        }
        if new.is_empty() { return vec![] }
        if !stays { for (was, ..) in &new { self.all.remove(was); } }
        let worn = new.iter().map(|(_, path, _, drawn)| (path.clone(), drawn.clone())).collect();
        for (_, path, look, drawn) in new { let id = os::id(&path); self.all.insert(path, Own { look, id, drawn }); }
        self.save();
        worn
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn look(icon: &str) -> Look { Look { icon: Some(icon.into()), color: Some([0.7, 0.1, 20.0]) } }

    #[test]
    fn stays_with_its_folder() {
        let d = tempfile::tempdir().unwrap(); let (d, file) = (d.path(), d.path().join("looks.json"));
        fs::create_dir_all(d.join("a/in")).unwrap();
        let mut looks = Looks::open(file.clone());
        assert_eq!(looks.get(&d.join("a")), None);
        looks.set(&d.join("a"), look("sun"), Some("1".into())); looks.set(&d.join("a/in"), look("cat"), None);
        // Moved by somebody else, and another one put in its place.
        fs::rename(d.join("a"), d.join("b")).unwrap(); fs::create_dir(d.join("a")).unwrap();
        let mut looks = Looks::open(file.clone());
        assert_eq!((looks.get(&d.join("b")), looks.get(&d.join("a")), looks.get(&d.join("b/in"))), (Some(look("sun")), None, Some(look("cat"))));
        assert_eq!(looks.moved, [(d.join("b"), Some("1".into())), (d.join("b/in"), None)]);
        // Moved by us.
        fs::rename(d.join("b"), d.join("c")).unwrap(); assert_eq!(looks.follow(&[(d.join("b"), d.join("c"))], false).len(), 2);
        assert_eq!((looks.worn(&[d.join("c")]).len(), looks.worn(&[d.join("c/in")]).len(), looks.worn(&[d.join("b")]).len()), (2, 1, 0));
        assert_eq!((looks.get(&d.join("c")), looks.get(&d.join("c/in"))), (Some(look("sun")), Some(look("cat"))));
        // Copied by us.
        fs::create_dir_all(d.join("e/in")).unwrap(); looks.follow(&[(d.join("c"), d.join("e"))], true);
        assert_eq!((looks.get(&d.join("c")), looks.get(&d.join("e/in"))), (Some(look("sun")), Some(look("cat"))));
    }
    #[test]
    fn a_broken_file_is_kept() {
        let d = tempfile::tempdir().unwrap(); let file = d.path().join("looks.json");
        fs::write(&file, "{oops").unwrap(); let _ = Looks::open(file.clone());
        assert_eq!(fs::read_to_string(d.path().join("looks.broken")).unwrap(), "{oops");
    }
}
