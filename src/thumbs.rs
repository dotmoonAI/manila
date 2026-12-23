//! Small versions of pictures, made once and kept.
use image::{codecs::jpeg::JpegEncoder, imageops::FilterType, DynamicImage, ImageDecoder, ImageReader, Limits};
use sha2::{Digest, Sha256};
use std::{fs, io::Cursor, path::Path, time::{Duration, SystemTime}};

const MOST: u32 = 400;

pub fn small(path: &Path, cache: &Path) -> Option<Vec<u8>> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > 200 << 20 || !path.extension().is_some_and(|e| crate::files::PICTURES.iter().any(|p| e.eq_ignore_ascii_case(p))) { return None }
    let time = meta.modified().ok()?.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_nanos();
    let key = Sha256::digest(format!("{}\0{time}\0{}", path.display(), meta.len()));
    let kept = cache.join(key[..16].iter().map(|b| format!("{b:02x}")).collect::<String>());
    if let Ok(bytes) = fs::read(&kept) { return Some(bytes) }
    let bytes = shrink(path)?;
    let _ = fs::write(kept, &bytes);
    Some(bytes)
}

fn shrink(path: &Path) -> Option<Vec<u8>> {
    let mut reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(900 << 20);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().ok()?;
    let turned = decoder.orientation().ok();
    let mut picture = DynamicImage::from_decoder(decoder).ok()?;
    if picture.width().max(picture.height()) > MOST * 2 { picture = picture.thumbnail(MOST * 2, MOST * 2) }
    if picture.width().max(picture.height()) > MOST { picture = picture.resize(MOST, MOST, FilterType::CatmullRom) }
    if let Some(turned) = turned { picture.apply_orientation(turned) }
    let mut out = vec![];
    let see_through = picture.color().has_alpha() && picture.to_rgba8().pixels().any(|p| p[3] < 255);
    if see_through { picture.to_rgba8().write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png).ok()? } else { JpegEncoder::new_with_quality(&mut out, 88).encode_image(&picture.to_rgb8()).ok()? }
    Some(out)
}

pub fn kind(bytes: &[u8]) -> &'static str { if bytes.starts_with(b"\x89PNG") { "image/png" } else { "image/jpeg" } }

/// Throws out what nobody has looked at for two months.
pub fn tidy(cache: &Path) {
    let Ok(all) = fs::read_dir(cache) else { return };
    for entry in all.flatten() {
        if entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|e| e > Duration::from_secs(60 * 86400))) { let _ = fs::remove_file(entry.path()); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn makes_small_ones() {
        let d = tempfile::tempdir().unwrap(); let d = d.path();
        image::RgbImage::from_pixel(1600, 800, image::Rgb([200, 30, 30])).save(d.join("a.jpg")).unwrap();
        image::RgbaImage::from_pixel(30, 60, image::Rgba([0, 0, 0, 0])).save(d.join("b.PNG")).unwrap();
        fs::write(d.join("c.png"), "not a picture").unwrap(); fs::write(d.join("d.txt"), "secret").unwrap();
        let cache = d.join("cache"); fs::create_dir(&cache).unwrap();
        let a = small(&d.join("a.jpg"), &cache).unwrap(); let b = small(&d.join("b.PNG"), &cache).unwrap();
        let size = |b: &[u8]| { let i = image::load_from_memory(b).unwrap(); (i.width(), i.height()) };
        assert_eq!((size(&a), kind(&a), size(&b), kind(&b)), ((400, 200), "image/jpeg", (30, 60), "image/png"));
        assert_eq!(small(&d.join("a.jpg"), &cache), Some(a)); assert_eq!(fs::read_dir(&cache).unwrap().count(), 2);
        assert!(small(&d.join("c.png"), &cache).is_none() && small(&d.join("d.txt"), &cache).is_none());
    }
}
