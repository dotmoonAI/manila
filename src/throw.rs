//! Throw: flick something off the window and it lands on your phone, or the other way around. It goes straight there over your own Wi-Fi.
//! The computer always calls and the phone answers, so nothing on the computer waits for strangers. Both have to know each other first:
//! they show the same three folders, and you say so on both. From then on everything between them is locked with a key only those two have.
use crate::{files, looks::Look, os, words, App, Reply};
use base64::{prelude::BASE64_STANDARD, Engine};
use ring::{aead, agreement, digest, hmac, rand::{SecureRandom, SystemRandom}};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::{HashMap, HashSet, VecDeque}, fs::{self, File}, io::{self, Read, Write}, net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket}, path::{Path, PathBuf}, sync::{atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}, mpsc, Condvar, Mutex}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Emitter, Manager, State};

pub const PORT: u16 = 47653;
const HELLO: &[u8] = b"MNLT1";
const ASK: &[u8] = b"manilla throw 1?";
const ANSWER: &[u8] = b"manilla throw 1!";
/// How much of a file goes in one piece, and how long a list of files may be.
const PIECE: usize = 256 * 1024;
const LONG: usize = 16 << 20;
const MOST: usize = 50_000;
const PATIENCE: Duration = Duration::from_secs(15);

// ---- the lock

fn oops<T>(why: &str) -> io::Result<T> { Err(io::Error::new(io::ErrorKind::InvalidData, why.to_owned())) }
fn mac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut all = hmac::Context::with_key(&hmac::Key::new(hmac::HMAC_SHA256, key));
    for part in parts { all.update(part) }
    all.sign().as_ref().try_into().unwrap()
}
fn sum(parts: &[&[u8]]) -> [u8; 32] {
    let mut all = digest::Context::new(&digest::SHA256);
    for part in parts { all.update(part) }
    all.finish().as_ref().try_into().unwrap()
}

/// One direction of the line. Every piece has its own number, so none can be left out, repeated or swapped.
struct Lock { key: aead::LessSafeKey, n: u64 }
impl Lock {
    fn new(key: &[u8]) -> Self { Lock { key: aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_256_GCM, key).unwrap()), n: 0 } }
    fn number(&mut self) -> aead::Nonce { let mut out = [0; 12]; out[4..].copy_from_slice(&self.n.to_be_bytes()); self.n += 1; aead::Nonce::assume_unique_for_key(out) }
}
struct Mouth { line: TcpStream, lock: Lock }
impl Mouth {
    /// `kind` is 0 for words and 1 for a piece of a file.
    fn send(&mut self, kind: u8, bytes: &[u8]) -> io::Result<()> {
        let mut out = Vec::with_capacity(bytes.len() + 21);
        out.extend_from_slice(&[0; 4]); out.push(kind); out.extend_from_slice(bytes);
        let number = self.lock.number();
        let tag = self.lock.key.seal_in_place_separate_tag(number, aead::Aad::empty(), &mut out[4..]).map_err(|_| io::ErrorKind::InvalidData)?;
        out.extend_from_slice(tag.as_ref());
        let long = (out.len() - 4) as u32;
        out[..4].copy_from_slice(&long.to_be_bytes());
        self.line.write_all(&out)
    }
    fn say(&mut self, what: &Value) -> io::Result<()> { self.send(0, what.to_string().as_bytes()) }
}
struct Ear { line: TcpStream, lock: Lock, most: usize }
impl Ear {
    fn hear(&mut self) -> io::Result<(u8, Vec<u8>)> {
        let mut long = [0; 4];
        self.line.read_exact(&mut long)?;
        let long = u32::from_be_bytes(long) as usize;
        if !(17..=self.most).contains(&long) { return oops("too long") }
        let mut bytes = vec![0; long];
        self.line.read_exact(&mut bytes)?;
        let number = self.lock.number();
        let Ok(plain) = self.lock.key.open_in_place(number, aead::Aad::empty(), &mut bytes) else { return oops("not from them") };
        let n = plain.len();
        bytes.truncate(n);
        Ok((bytes.remove(0), bytes))
    }
    fn words(&mut self) -> io::Result<Value> { match self.hear()? { (0, bytes) => Ok(serde_json::from_slice(&bytes)?), _ => oops("not words") } }
}

struct Keys { all: [u8; 32], root: [u8; 32] }
impl Keys { fn get(&self, what: &str) -> [u8; 32] { mac(&self.root, &[what.as_bytes(), &[1]]) } }

/// Both make a new secret for every line. The computer first says which one it is going to show, so nobody in between can look for one that fits.
fn greet(line: &mut TcpStream) -> io::Result<Keys> {
    let own = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &SystemRandom::new()).map_err(|_| io::ErrorKind::Other)?;
    let shown = own.compute_public_key().map_err(|_| io::ErrorKind::Other)?;
    let promise = sum(&[shown.as_ref()]);
    line.write_all(&[HELLO, &promise].concat())?;
    let mut theirs = [0; 65];
    line.read_exact(&mut theirs)?;
    line.write_all(shown.as_ref())?;
    let all = sum(&[HELLO, &promise, &theirs, shown.as_ref()]);
    let root = agreement::agree_ephemeral(own, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, theirs), |both| mac(&all, &[both])).or_else(|_| oops("no key"))?;
    Ok(Keys { all, root })
}

// ---- who knows whom

#[derive(Serialize, Deserialize, Default)]
struct Known { me: String, friends: HashMap<String, String>, #[serde(default)] at: Option<SocketAddr>, /** What you typed, when it can't be found by itself. */ #[serde(default)] name: Option<String> }

#[derive(Default)]
pub struct Throw {
    file: PathBuf, known: Mutex<Known>, meeting: AtomicBool, wake: Condvar, asleep: Mutex<()>,
    line: Mutex<Option<Line>>, next: AtomicU64,
    /// The folder you are looking at. What comes lands there.
    pub here: Mutex<PathBuf>,
}
struct Line { say: mpsc::Sender<Out>, socket: TcpStream, sure: bool, see: [u8; 3], mine: bool, theirs: bool, id: String, keep: [u8; 32], caught: HashMap<u64, Vec<PathBuf>> }
enum Out { Say(Value), Throw(Job) }

impl Throw {
    pub fn open(data: &Path) -> Self {
        let file = data.join("throw");
        let mut known: Known = fs::read(&file).ok().and_then(|b| os::unseal(&b)).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        if known.me.is_empty() { let mut me = [0; 16]; let _ = SystemRandom::new().fill(&mut me); known.me = BASE64_STANDARD.encode(me) }
        Throw { file, known: Mutex::new(known), ..Default::default() }
    }
    fn save(&self, known: &Known) { if let Some(sealed) = serde_json::to_vec(known).ok().and_then(|b| os::seal(&b)) { let new = self.file.with_extension("new"); if fs::write(&new, sealed).is_ok() { let _ = fs::rename(new, &self.file); } } }
    fn state(&self) -> Value {
        let line = self.line.lock().unwrap();
        json!({ "known": !self.known.lock().unwrap().friends.is_empty(), "near": line.as_ref().is_some_and(|l| l.sure), "see": line.as_ref().filter(|l| !l.sure).map(|l| l.see), "said": line.as_ref().is_some_and(|l| l.mine) })
    }
    fn wake(&self) { let _guard = self.asleep.lock().unwrap(); self.wake.notify_all() }
    fn say(&self, what: Value) -> bool { self.line.lock().unwrap().as_ref().is_some_and(|l| l.say.send(Out::Say(what)).is_ok()) }
}
fn tell(app: &AppHandle, what: Value) { let _ = app.emit_to("main", "throw", what); }
fn news(app: &AppHandle) { let mut state = app.state::<App>().throw.state(); state["do"] = "line".into(); tell(app, state) }

/// Once you have said yes on both, they know each other.
fn agree(app: &AppHandle, line: &mut Line) {
    if line.sure || !line.mine || !line.theirs { return }
    line.sure = true;
    let throw = &app.state::<App>().throw;
    throw.meeting.store(false, SeqCst);
    let mut known = throw.known.lock().unwrap();
    known.friends.insert(line.id.clone(), BASE64_STANDARD.encode(line.keep));
    throw.save(&known);
}

// ---- finding the phone

/// Every address this computer has in a network at home.
fn mine() -> Vec<Ipv4Addr> {
    let mut all = vec![];
    // Nothing is sent by this. It only says which way it would go.
    if let Ok(IpAddr::V4(ip)) = UdpSocket::bind("0.0.0.0:0").and_then(|s| { s.connect("192.0.2.1:9")?; s.local_addr() }).map(|a| a.ip()) { all.push(ip) }
    #[cfg(windows)]
    if let Ok(name) = std::env::var("COMPUTERNAME") { for at in std::net::ToSocketAddrs::to_socket_addrs(&(name.as_str(), 0)).into_iter().flatten() { if let IpAddr::V4(ip) = at.ip() { if !all.contains(&ip) { all.push(ip) } } } }
    all.retain(|ip| ip.is_private() || ip.is_link_local());
    all
}
/// Asks everybody in the network whether they are a phone with Manilla open. Only phones that know somebody, or want to, say yes.
fn look_around(last: Option<SocketAddr>) -> Vec<SocketAddr> {
    let mut found: Vec<SocketAddr> = vec![];
    #[cfg(feature = "driven")]
    if let Some(at) = std::env::var("MANILLA_NEAR").ok().and_then(|a| a.parse().ok()) { return vec![at] }
    let ears: Vec<UdpSocket> = mine().into_iter().filter_map(|ip| {
        let ear = UdpSocket::bind((ip, 0)).ok()?;
        ear.set_broadcast(true).ok()?; ear.set_read_timeout(Some(Duration::from_millis(40))).ok()?;
        let [a, b, c, _] = ip.octets();
        let _ = ear.send_to(ASK, (Ipv4Addr::BROADCAST, PORT)); let _ = ear.send_to(ASK, (Ipv4Addr::new(a, b, c, 255), PORT));
        // Some routers don't pass on what is for everybody.
        if let Some(last) = last { let _ = ear.send_to(ASK, last); }
        Some(ear)
    }).collect();
    let from = Instant::now();
    while !ears.is_empty() && from.elapsed() < Duration::from_millis(900) {
        for ear in &ears { let mut said = [0; 64]; if let Ok((n, who)) = ear.recv_from(&mut said) { let at = SocketAddr::new(who.ip(), PORT); if &said[..n] == ANSWER && !found.contains(&at) { found.push(at) } } }
    }
    found
}

/// Where something is that you typed: an address, or a name that this computer or its network knows.
fn named(name: &str) -> Vec<SocketAddr> { std::net::ToSocketAddrs::to_socket_addrs(&(name, PORT)).map(|all| all.collect()).unwrap_or_default() }

/// Runs as long as the window does.
pub fn seek(app: AppHandle) {
    let state = app.state::<App>();
    let throw = &state.throw;
    let mut strangers: HashMap<SocketAddr, Instant> = HashMap::new();
    loop {
        let meeting = throw.meeting.load(SeqCst);
        let (alone, last, name) = { let known = throw.known.lock().unwrap(); (known.friends.is_empty(), known.at, known.name.clone()) };
        if meeting || !alone {
            strangers.retain(|_, when| when.elapsed() < Duration::from_secs(if meeting { 2 } else { 45 }));
            let mut found = look_around(last);
            for at in name.iter().flat_map(|n| named(n)).take(4) { if !found.contains(&at) { found.push(at) } }
            for at in found {
                if strangers.contains_key(&at) { continue }
                let was_sure = call(&app, at).unwrap_or(false);
                let had = throw.line.lock().unwrap().take();
                if let Some(line) = had { let _ = line.socket.shutdown(std::net::Shutdown::Both); news(&app) }
                if !was_sure { strangers.insert(at, Instant::now()); }
            }
        }
        let guard = throw.asleep.lock().unwrap();
        // Asking is cheap, but a phone that isn't there doesn't have to be asked all the time.
        let _ = throw.wake.wait_timeout(guard, Duration::from_millis(if meeting { 700 } else if alone { 3_600_000 } else { 3500 }));
    }
}

/// One line to one phone, until it ends. Says whether it was one we know.
fn call(app: &AppHandle, at: SocketAddr) -> io::Result<bool> {
    let state = app.state::<App>();
    let throw = &state.throw;
    let mut socket = TcpStream::connect_timeout(&at, Duration::from_secs(3))?;
    socket.set_nodelay(true)?; socket.set_read_timeout(Some(Duration::from_secs(5)))?; socket.set_write_timeout(Some(PATIENCE))?;
    let keys = greet(&mut socket)?;
    let mut mouth = Mouth { line: socket.try_clone()?, lock: Lock::new(&keys.get("computer")) };
    let mut ear = Ear { line: socket.try_clone()?, lock: Lock::new(&keys.get("phone")), most: 4096 };
    // First who we are, then that we really are the one from last time.
    let meeting = throw.meeting.load(SeqCst);
    mouth.say(&json!({ "id": throw.known.lock().unwrap().me, "meet": meeting }))?;
    let hello = ear.words()?;
    let Some(id) = hello["id"].as_str().filter(|id| id.len() < 64).map(str::to_owned) else { return oops("nobody") };
    let key = throw.known.lock().unwrap().friends.get(&id).and_then(|k| BASE64_STANDARD.decode(k).ok());
    mouth.say(&json!({ "proof": key.as_ref().map(|k| BASE64_STANDARD.encode(mac(k, &[b"computer", &keys.all]))) }))?;
    let proof = ear.words()?["proof"].as_str().and_then(|p| BASE64_STANDARD.decode(p).ok());
    let sure = match (&key, &proof) { (Some(key), Some(proof)) => { let mut whole = b"phone".to_vec(); whole.extend_from_slice(&keys.all); hmac::verify(&hmac::Key::new(hmac::HMAC_SHA256, key), &whole, proof).is_ok() } _ => false };
    if !sure && !(meeting && hello["meet"] == true) { return Ok(false) }

    let (say, hear) = mpsc::channel();
    let see = keys.get("see");
    *throw.line.lock().unwrap() = Some(Line { say: say.clone(), socket: socket.try_clone()?, sure, see: [see[0], see[1], see[2]], mine: false, theirs: false, id, keep: keys.get("keep"), caught: HashMap::new() });
    if sure { let mut known = throw.known.lock().unwrap(); if known.at != Some(at) { known.at = Some(at); throw.save(&known) } }
    socket.set_read_timeout(Some(PATIENCE))?;
    let (handle, over) = (app.clone(), socket.try_clone()?);
    std::thread::spawn(move || { let _ = speak(&handle, mouth, hear); let _ = over.shutdown(std::net::Shutdown::Both); });
    news(app);
    ear.most = LONG;
    let mut catch: Option<Catch> = None;
    let end = listen(app, &mut ear, &mut catch);
    if let Some(catch) = catch { let id = catch.id; drop(catch); tell(app, json!({ "do": "lost", "id": id, "why": "It got lost on the way." })) }
    let sure = throw.line.lock().unwrap().as_ref().is_some_and(|l| l.sure);
    end.map(|()| sure).or(Ok(sure))
}

// ---- what is on its way

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Entry { path: String, #[serde(default)] dir: bool, #[serde(default)] size: u64, #[serde(default)] time: u64, #[serde(default, skip_serializing_if = "Option::is_none")] look: Option<Look> }
struct Job { id: u64, list: Vec<Entry>, from: Vec<PathBuf>, spot: Value }

/// Everything in there, with the folders before what is in them. Links are left out, so nothing from somewhere else goes along.
fn pack(paths: &[PathBuf], look: impl Fn(&Path) -> Option<Look>) -> io::Result<(Vec<Entry>, Vec<PathBuf>)> {
    let (mut list, mut from) = (vec![], vec![]);
    let mut left: VecDeque<(PathBuf, String)> = paths.iter().filter_map(|p| Some((p.clone(), p.file_name()?.to_string_lossy().into_owned()))).collect();
    let tops = left.len();
    while let Some((path, name)) = left.pop_front() {
        let own = fs::symlink_metadata(&path)?;
        let meta = if own.file_type().is_symlink() { if list.len() < tops { fs::metadata(&path)? } else { continue } } else { own };
        if !meta.is_dir() && !meta.is_file() { continue }
        if list.len() == MOST { return Err(io::ErrorKind::FileTooLarge.into()) }
        if meta.is_dir() { for one in fs::read_dir(&path)? { let one = one?; left.push_back((one.path(), format!("{name}/{}", one.file_name().to_string_lossy()))) } }
        let time = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
        list.push(Entry { path: name, dir: meta.is_dir(), size: if meta.is_dir() { 0 } else { meta.len() }, time, look: if meta.is_dir() { look(&path) } else { None } });
        from.push(path);
    }
    if list.is_empty() { return Err(io::ErrorKind::NotFound.into()) }
    Ok((list, from))
}

/// Says everything that has to be said, and between two pieces of a file also something short.
fn speak(app: &AppHandle, mut mouth: Mouth, hear: mpsc::Receiver<Out>) -> io::Result<()> {
    let mut jobs: VecDeque<Job> = VecDeque::new();
    let mut piece = vec![0; PIECE];
    // The file it is at, what is left of it, and how much of everything is gone.
    let mut now: Option<(usize, Option<File>, u64, u64)> = None;
    let mut told = Instant::now();
    loop {
        let next = if jobs.is_empty() { hear.recv_timeout(Duration::from_secs(4)) } else { hear.try_recv().map_err(|e| if e == mpsc::TryRecvError::Empty { mpsc::RecvTimeoutError::Timeout } else { mpsc::RecvTimeoutError::Disconnected }) };
        match next {
            Ok(Out::Say(what)) => { mouth.say(&what)?; continue }
            Ok(Out::Throw(job)) => { jobs.push_back(job); continue }
            Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
            Err(mpsc::RecvTimeoutError::Timeout) if jobs.is_empty() => { mouth.say(&json!({ "do": "here" }))?; continue }
            Err(_) => {}
        }
        let job = jobs.front().unwrap();
        let Some((at, file, left, gone)) = &mut now else {
            mouth.say(&json!({ "do": "throw", "id": job.id, "list": job.list, "spot": job.spot }))?;
            now = Some((0, None, 0, 0)); continue;
        };
        let whole: u64 = job.list.iter().map(|e| e.size).sum();
        if *at == job.list.len() { jobs.pop_front(); now = None; continue }
        let entry = &job.list[*at];
        if entry.dir || entry.size == 0 { *at += 1; continue }
        let step = (|| {
            if file.is_none() { *file = Some(File::open(&job.from[*at])?); *left = entry.size }
            let want = (*left).min(PIECE as u64) as usize;
            file.as_mut().unwrap().read_exact(&mut piece[..want]).map(|()| want)
        })();
        match step {
            Ok(n) => { mouth.send(1, &piece[..n])?; *left -= n as u64; *gone += n as u64; if *left == 0 { *file = None; *at += 1 } }
            // It changed while it was being thrown, or it is gone.
            Err(e) => { let id = job.id; mouth.say(&json!({ "do": "stop", "id": id }))?; tell(app, json!({ "do": "missed", "id": id, "why": words(e) })); jobs.pop_front(); now = None; continue }
        }
        if told.elapsed() > Duration::from_millis(80) { told = Instant::now(); tell(app, json!({ "do": "far", "id": job.id, "far": *gone as f64 / whole.max(1) as f64 })) }
    }
}

/// A name that works here too, whatever it was called over there.
fn safe(name: &str) -> Option<String> {
    let clean: String = name.chars().map(|c| if c < ' ' || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let clean = clean.trim().trim_end_matches(['.', ' ']);
    if clean.is_empty() || clean.len() > 250 { return None }
    let stem = clean.split('.').next().unwrap_or("").to_uppercase();
    let taken = ["CON", "PRN", "AUX", "NUL"].contains(&&*stem) || stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit());
    Some(if taken { format!("_{clean}") } else { clean.to_owned() })
}

/// Something that is coming. It is put together in a hidden folder, and only gets its real name once all of it is there.
struct Catch { id: u64, to: PathBuf, room: PathBuf, list: Vec<Entry>, places: Vec<PathBuf>, at: usize, file: Option<File>, left: u64, got: u64, whole: u64 }
impl Drop for Catch { fn drop(&mut self) { self.file = None; let _ = fs::remove_dir_all(&self.room); } }
impl Catch {
    fn new(id: u64, list: Vec<Entry>, to: PathBuf) -> io::Result<Self> {
        if list.is_empty() || list.len() > MOST { return oops("nothing") }
        let mut mark = [0; 6]; let _ = SystemRandom::new().fill(&mut mark);
        let room = to.join(format!(".manilla-{}", mark.iter().map(|b| format!("{b:02x}")).collect::<String>()));
        fs::create_dir(&room)?; os::hide(&room);
        let whole = list.iter().fold(0u64, |n, e| n.saturating_add(e.size));
        let mut catch = Catch { id, to, room, list, places: vec![], at: 0, file: None, left: 0, got: 0, whole };
        // Where every folder went, by what it was called over there.
        let mut folders: HashMap<String, PathBuf> = HashMap::new();
        let mut taken: HashSet<PathBuf> = HashSet::new();
        for entry in &catch.list {
            let (above, name) = entry.path.rsplit_once('/').unwrap_or(("", &entry.path));
            let home = if above.is_empty() { &catch.room } else { match folders.get(above) { Some(p) => p, None => return oops("a folder is missing") } };
            let Some(name) = safe(name) else { return Err(io::ErrorKind::InvalidFilename.into()) };
            let mut place = files::free(home, &name, entry.dir);
            for n in 2.. { if taken.insert(place.clone()) { break } place = home.join(format!("{n} {name}")) }
            if entry.dir { fs::create_dir(&place)?; folders.insert(entry.path.clone(), place.clone()); }
            catch.places.push(place);
        }
        catch.next()?;
        Ok(catch)
    }
    /// Goes on to the next file that has something in it. The empty ones are made on the way.
    fn next(&mut self) -> io::Result<()> {
        while self.at < self.list.len() {
            let entry = &self.list[self.at];
            if !entry.dir {
                let file = File::options().write(true).create_new(true).open(&self.places[self.at])?;
                if entry.size > 0 { self.left = entry.size; self.file = Some(file); return Ok(()) }
            }
            self.at += 1;
        }
        Ok(())
    }
    fn piece(&mut self, bytes: &[u8]) -> io::Result<()> {
        let Some(file) = self.file.as_mut().filter(|_| bytes.len() as u64 <= self.left) else { return oops("too much") };
        file.write_all(bytes)?;
        self.left -= bytes.len() as u64; self.got += bytes.len() as u64;
        if self.left > 0 { return Ok(()) }
        if let Some(time) = SystemTime::UNIX_EPOCH.checked_add(Duration::from_secs(self.list[self.at].time)) { let _ = file.set_modified(time); }
        self.file = None; self.at += 1;
        self.next()
    }
    fn whole(&self) -> bool { self.at == self.list.len() }
    /// Now it gets its name. Never one that is already there.
    fn land(self) -> io::Result<(Vec<(PathBuf, Option<Look>)>, Vec<(PathBuf, Look)>)> {
        let (mut out, mut homes) = (vec![], HashMap::new());
        for (entry, place) in self.list.iter().zip(&self.places).filter(|(e, _)| !e.path.contains('/')) {
            let to = files::free(&self.to, &place.file_name().unwrap().to_string_lossy(), entry.dir);
            if let Err(e) = os::shift(place, &to) { for (made, _) in &out { let _: &PathBuf = made; let _ = if made.is_dir() { fs::remove_dir_all(made) } else { fs::remove_file(made) }; } return Err(e) }
            homes.insert(place.clone(), to.clone());
            out.push((to, entry.look.clone()));
        }
        // What the folders wore over there, deep inside too.
        let looks = self.list.iter().zip(&self.places).filter_map(|(e, place)| {
            let look = e.look.clone()?;
            let deep = place.strip_prefix(&self.room).ok()?;
            let top = homes.get(&self.room.join(deep.components().next()?))?;
            Some((deep.components().skip(1).fold(top.clone(), |at, one| at.join(one)), look))
        }).collect();
        Ok((out, looks))
    }
}

fn listen(app: &AppHandle, ear: &mut Ear, catch: &mut Option<Catch>) -> io::Result<()> {
    let state = app.state::<App>();
    let throw = &state.throw;
    let mut told = Instant::now();
    // What it no longer wants, because something was wrong with it.
    let mut lost = None;
    loop {
        let sure = throw.line.lock().unwrap().as_ref().is_some_and(|l| l.sure);
        let (kind, bytes) = ear.hear()?;
        if kind == 1 {
            let Some(now) = catch else { if lost.is_some() { continue } return oops("nothing is coming") };
            if let Err(e) = now.piece(&bytes) { lost = Some(now.id); miss(app, now.id, e); *catch = None; continue }
            if told.elapsed() > Duration::from_millis(80) { told = Instant::now(); tell(app, json!({ "do": "nearer", "id": now.id, "far": now.got as f64 / now.whole.max(1) as f64 })) }
        } else {
            let said: Value = serde_json::from_slice(&bytes)?;
            let id = said["id"].as_u64().unwrap_or(0);
            match said["do"].as_str().unwrap_or("") {
                "yes" if !sure => { if let Some(line) = throw.line.lock().unwrap().as_mut() { line.theirs = true; agree(app, line) } news(app) }
                "no" => return Ok(()),
                "throw" if sure && catch.is_none() => {
                    lost = None;
                    let here = throw.here.lock().unwrap().clone();
                    let to = if here.is_absolute() && here.is_dir() { here } else { dirs::download_dir().or_else(dirs::home_dir).unwrap_or(here) };
                    let list: Vec<Entry> = serde_json::from_value(said["list"].clone())?;
                    let tops: Vec<Value> = list.iter().filter(|e| !e.path.contains('/')).take(6).map(|e| json!({ "name": e.path, "dir": e.dir, "look": e.look, "full": true })).collect();
                    let n = list.iter().filter(|e| !e.path.contains('/')).count();
                    match Catch::new(id, list, to.clone()) { Ok(new) => { *catch = Some(new); tell(app, json!({ "do": "coming", "id": id, "n": n, "things": tops, "to": to, "spot": said["spot"] })) } Err(e) => { lost = Some(id); miss(app, id, e) } }
                }
                "stop" => if catch.as_ref().is_some_and(|c| c.id == id) { *catch = None; tell(app, json!({ "do": "lost", "id": id, "why": "It got lost on the way." })) },
                "caught" => tell(app, json!({ "do": "there", "id": id })),
                "missed" => tell(app, json!({ "do": "missed", "id": id, "why": said["why"].as_str().unwrap_or("That didn’t work.") })),
                // They want it back.
                "back" if sure => {
                    let paths = throw.line.lock().unwrap().as_mut().and_then(|l| l.caught.remove(&id)).unwrap_or_default();
                    if !paths.is_empty() { let ok = files::trash(&paths).is_ok(); throw.say(json!({ "do": "returned", "id": id, "ok": ok })); tell(app, json!({ "do": "returned" })) }
                }
                _ => {}
            }
        }
        if catch.as_ref().is_some_and(Catch::whole) {
            let done = catch.take().unwrap(); let id = done.id;
            match done.land() {
                Ok((all, looks)) => {
                    { let mut own = state.looks.lock().unwrap(); for (path, look) in looks { own.set(&path, look, None) } }
                    if let Some(line) = throw.line.lock().unwrap().as_mut() { line.caught.insert(id, all.iter().map(|a| a.0.clone()).collect()); }
                    throw.say(json!({ "do": "caught", "id": id }));
                    tell(app, json!({ "do": "caught", "id": id, "things": all.iter().map(|(path, look)| json!({ "path": path, "name": path.file_name().map(|n| n.to_string_lossy()), "dir": path.is_dir(), "look": look })).collect::<Vec<_>>() }));
                }
                Err(e) => miss(app, id, e),
            }
        }
    }
}
fn miss(app: &AppHandle, id: u64, why: io::Error) { let why = words(why); app.state::<App>().throw.say(json!({ "do": "missed", "id": id, "why": why })); tell(app, json!({ "do": "lost", "id": id, "why": why })) }

// ---- what the page can ask for

#[tauri::command]
pub fn throw_state(state: State<App>) -> Value { state.throw.state() }

/// Starts or stops looking for a phone we don't know yet.
#[tauri::command]
pub fn throw_meet(state: State<App>, on: bool) -> Value {
    let throw = &state.throw;
    throw.meeting.store(on, SeqCst);
    // Whoever is there but isn't sure yet goes when you stop.
    if !on { if let Some(line) = throw.line.lock().unwrap().as_ref().filter(|l| !l.sure) { let _ = line.socket.shutdown(std::net::Shutdown::Both); } }
    throw.wake();
    throw.state()
}
/// For a phone that isn't found by itself: another part of the network, or a private one between your things.
#[tauri::command(async)]
pub fn throw_at(state: State<App>, name: String) -> Reply<()> {
    let name = name.trim().trim_matches(['[', ']']).to_owned();
    if name.is_empty() || name.len() > 253 || !name.chars().all(|c| c.is_alphanumeric() || ".-_:%".contains(c)) { return Err("That isn’t a name or an address.".into()) }
    if named(&name).is_empty() { return Err("I can’t find anything with that name.".into()) }
    { let mut known = state.throw.known.lock().unwrap(); known.name = Some(name); state.throw.save(&known); }
    state.throw.wake();
    Ok(())
}
/// Whether the three folders are the same on both.
#[tauri::command]
pub fn throw_same(app: AppHandle, state: State<App>, yes: bool) {
    if let Some(line) = state.throw.line.lock().unwrap().as_mut().filter(|l| !l.sure) {
        let _ = line.say.send(Out::Say(json!({ "do": if yes { "yes" } else { "no" } })));
        if yes { line.mine = true; agree(&app, line) }
        else { let socket = line.socket.try_clone(); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(200)); if let Ok(s) = socket { let _ = s.shutdown(std::net::Shutdown::Both); } }); }
    }
    news(&app);
}
#[tauri::command(async)]
pub fn throw_to(state: State<App>, paths: Vec<PathBuf>, spot: Value) -> Reply<u64> {
    let (list, from) = pack(&paths, |p| state.looks.lock().unwrap().get(p)).map_err(|e| if e.kind() == io::ErrorKind::FileTooLarge { "That is too much for one throw.".into() } else { words(e) })?;
    let id = state.throw.next.fetch_add(1, SeqCst) + 1;
    let line = state.throw.line.lock().unwrap();
    line.as_ref().filter(|l| l.sure).and_then(|l| l.say.send(Out::Throw(Job { id, list, from, spot })).ok()).ok_or("Your phone isn’t here right now.")?;
    Ok(id)
}
#[tauri::command]
pub fn throw_back(state: State<App>, id: u64) -> Reply<()> { if state.throw.say(json!({ "do": "back", "id": id })) { Ok(()) } else { Err("Your phone isn’t here right now.".into()) } }
/// They no longer know each other.
#[tauri::command]
pub fn throw_forget(app: AppHandle, state: State<App>) {
    { let mut known = state.throw.known.lock().unwrap(); known.friends.clear(); known.at = None; known.name = None; state.throw.save(&known); }
    if let Some(line) = state.throw.line.lock().unwrap().take() { let _ = line.socket.shutdown(std::net::Shutdown::Both); }
    news(&app);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_that_work_here() {
        assert_eq!(safe("a:b?.txt").as_deref(), Some("a_b_.txt"));
        assert_eq!(safe("../../x").as_deref(), Some(".._.._x"));
        assert_eq!((safe(".."), safe("  "), safe(".")), (None, None, None));
        assert_eq!((safe("con.txt").as_deref(), safe("COM1").as_deref(), safe("Compass").as_deref()), (Some("_con.txt"), Some("_COM1"), Some("Compass")));
        assert_eq!(safe("Trip. ").as_deref(), Some("Trip"));
    }
    fn entry(path: &str, dir: bool, size: u64) -> Entry { Entry { path: path.into(), dir, size, time: 1_700_000_000, look: None } }
    #[test]
    fn catches_all_of_it_or_nothing() {
        let d = tempfile::tempdir().unwrap(); let to = d.path().to_path_buf();
        fs::create_dir(to.join("Trip")).unwrap();
        let list = vec![entry("Trip", true, 0), Entry { look: Some(serde_json::from_value(json!({ "icon": "cat" })).unwrap()), ..entry("Trip/Deep", true, 0) }, entry("Trip/empty", false, 0), entry("Trip/Deep/a.txt", false, 5)];
        let mut catch = Catch::new(1, list.clone(), to.clone()).unwrap();
        catch.piece(b"he").unwrap(); assert!(!catch.whole()); catch.piece(b"llo").unwrap(); assert!(catch.whole());
        let room = catch.room.clone();
        let (made, looks) = catch.land().unwrap();
        assert_eq!(made[0].0, to.join("Trip 2"));
        assert_eq!(looks.iter().map(|l| &l.0).collect::<Vec<_>>(), [&to.join("Trip 2/Deep")]);
        assert_eq!(fs::read_to_string(to.join("Trip 2/Deep/a.txt")).unwrap(), "hello");
        assert!(to.join("Trip 2/empty").exists() && !room.exists());
        // One that stops halfway leaves nothing behind.
        let mut half = Catch::new(2, list, to.clone()).unwrap(); half.piece(b"he").unwrap(); drop(half);
        assert_eq!(fs::read_dir(&to).unwrap().count(), 2);
        assert!(Catch::new(3, vec![entry("a", false, 2)], to.clone()).unwrap().piece(b"too much").is_err());
        assert!(Catch::new(4, vec![entry("../a", false, 2)], to.clone()).is_err());
        assert!(Catch::new(5, vec![entry("x/a", false, 2)], to).is_err());
    }
    #[test]
    fn packs_folders_before_what_is_in_them() {
        let d = tempfile::tempdir().unwrap(); let trip = d.path().join("Trip");
        fs::create_dir_all(trip.join("Deep")).unwrap(); fs::write(trip.join("Deep/a"), "hey").unwrap();
        let (list, from) = pack(&[trip.clone()], |_| None).unwrap();
        assert_eq!(list.iter().map(|e| (e.path.as_str(), e.dir, e.size)).collect::<Vec<_>>(), [("Trip", true, 0), ("Trip/Deep", true, 0), ("Trip/Deep/a", false, 3)]);
        assert_eq!(from[2], trip.join("Deep/a"));
        assert!(pack(&[d.path().join("nope")], |_| None).is_err());
    }
}
