//! Writes a PDF with one picture per page (pictures → PDF). Pure: pictures
//! come in as bytes, so it is unit tested without files or ffmpeg.
//!
//! A JPEG goes in as it is (PDF reads JPEG itself, so nothing is lost or
//! re-encoded) and its EXIF orientation is applied by the page's matrix.
//! Anything else arrives as raw RGB from ffmpeg and is zlib-compressed here.

use flate2::Compression;
use flate2::write::ZlibEncoder;
use std::io::{self, Write};

/// A page's longest side, in points: A4's long side, so pages print at a
/// sensible size whatever the picture's pixel count.
const PAGE_LONG_SIDE: f64 = 842.0;

pub enum Pixels {
    /// A baseline or progressive JPEG file, embedded unchanged.
    Jpeg(Vec<u8>),
    /// `width × height × 3` bytes of RGB.
    Rgb(Vec<u8>),
}

pub struct Picture {
    /// As stored (before the orientation is applied).
    pub width: u32,
    pub height: u32,
    pub gray: bool,
    /// EXIF orientation, 1…8 (1 = as stored).
    pub orientation: u8,
    pub pixels: Pixels,
}

/// What `jpeg_info` found in a JPEG that a PDF can hold as it is.
#[derive(Debug, PartialEq)]
pub struct JpegInfo {
    pub width: u32,
    pub height: u32,
    pub gray: bool,
    pub orientation: u8,
}

fn u16_be(b: &[u8], i: usize) -> Option<u16> {
    Some(u16::from_be_bytes([*b.get(i)?, *b.get(i + 1)?]))
}

/// Reads a JPEG's size and colours, or None when a PDF can't take it
/// unchanged (CMYK, 12-bit, arithmetic coding, damaged…).
pub fn jpeg_info(data: &[u8]) -> Option<JpegInfo> {
    if !data.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    let mut orientation = 1;
    let mut i = 2;
    loop {
        // Markers may be padded with extra 0xFF bytes.
        while *data.get(i)? == 0xFF && *data.get(i + 1)? == 0xFF {
            i += 1;
        }
        if *data.get(i)? != 0xFF {
            return None;
        }
        let marker = *data.get(i + 1)?;
        let len = u16_be(data, i + 2)? as usize;
        let body = data.get(i + 4..i + 2 + len)?;
        match marker {
            0xE1 if body.starts_with(b"Exif\0\0") => orientation = exif_orientation(&body[6..]).unwrap_or(1),
            // Baseline, extended and progressive Huffman: what PDF readers decode.
            0xC0..=0xC2 => {
                let precision = *body.first()?;
                let height = u16_be(body, 1)? as u32;
                let width = u16_be(body, 3)? as u32;
                let components = *body.get(5)?;
                if precision != 8 || width == 0 || height == 0 || !matches!(components, 1 | 3) {
                    return None;
                }
                return Some(JpegInfo { width, height, gray: components == 1, orientation });
            }
            // Lossless, hierarchical or arithmetic: not for PDF readers.
            0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF => return None,
            // Image data before a frame header: damaged.
            0xDA => return None,
            _ => {}
        }
        i += 2 + len;
    }
}

/// Tag 0x0112 of the first IFD in a TIFF block (EXIF's layout).
fn exif_orientation(tiff: &[u8]) -> Option<u8> {
    let little = match tiff.get(0..2)? {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let u16_at = |i: usize| -> Option<u16> {
        let b = [*tiff.get(i)?, *tiff.get(i + 1)?];
        Some(if little { u16::from_le_bytes(b) } else { u16::from_be_bytes(b) })
    };
    let u32_at = |i: usize| -> Option<u32> {
        let b = [*tiff.get(i)?, *tiff.get(i + 1)?, *tiff.get(i + 2)?, *tiff.get(i + 3)?];
        Some(if little { u32::from_le_bytes(b) } else { u32::from_be_bytes(b) })
    };
    let ifd = u32_at(4)? as usize;
    let count = u16_at(ifd)? as usize;
    (0..count).find_map(|n| {
        let entry = ifd + 2 + n * 12;
        (u16_at(entry)? == 0x0112).then(|| u16_at(entry + 8)).flatten()
    })
    .and_then(|v| u8::try_from(v).ok())
    .filter(|v| (1..=8).contains(v))
}

/// The page's size in points for a picture shown `width × height` pixels.
pub fn page_size(width: u32, height: u32) -> (f64, f64) {
    let scale = PAGE_LONG_SIDE / width.max(height).max(1) as f64;
    (width as f64 * scale, height as f64 * scale)
}

/// Width and height as shown: orientations 5…8 turn the picture a quarter.
fn shown(p: &Picture) -> (u32, u32) {
    if (5..=8).contains(&p.orientation) { (p.height, p.width) } else { (p.width, p.height) }
}

/// The `cm` matrix that draws the picture's unit square onto a `w × h`
/// page, turned and mirrored as its EXIF orientation says.
pub fn matrix(orientation: u8, w: f64, h: f64) -> [f64; 6] {
    match orientation {
        2 => [-w, 0.0, 0.0, h, w, 0.0],
        3 => [-w, 0.0, 0.0, -h, w, h],
        4 => [w, 0.0, 0.0, -h, 0.0, h],
        5 => [0.0, -h, -w, 0.0, w, h],
        6 => [0.0, -h, w, 0.0, 0.0, h],
        7 => [0.0, h, w, 0.0, 0.0, 0.0],
        8 => [0.0, h, -w, 0.0, w, 0.0],
        _ => [w, 0.0, 0.0, h, 0.0, 0.0],
    }
}

/// "12.5", "842", "-0.33": short and exact enough for points.
fn num(v: f64) -> String {
    let s = format!("{v:.2}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s == "-0" { "0".into() } else { s.into() }
}

/// Writes pages as they come, so only one picture is in memory at a time.
/// Object numbers: 1 catalog, 2 page tree, then page, contents and image for
/// each picture.
pub struct Writer<W: Write> {
    out: W,
    pos: u64,
    offsets: Vec<u64>,
    pages: usize,
    added: usize,
}

impl<W: Write> Writer<W> {
    pub fn new(out: W, pages: usize) -> io::Result<Self> {
        let mut w = Writer { out, pos: 0, offsets: vec![0; 2 + 3 * pages], pages, added: 0 };
        // The second line's high bytes tell tools the file is binary.
        w.raw(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")?;
        w.object(1, b"<< /Type /Catalog /Pages 2 0 R >>")?;
        Ok(w)
    }

    fn raw(&mut self, bytes: &[u8]) -> io::Result<()> {
        self.out.write_all(bytes)?;
        self.pos += bytes.len() as u64;
        Ok(())
    }

    fn object(&mut self, n: usize, body: &[u8]) -> io::Result<()> {
        self.offsets[n - 1] = self.pos;
        self.raw(format!("{n} 0 obj\n").as_bytes())?;
        self.raw(body)?;
        self.raw(b"\nendobj\n")
    }

    fn stream(&mut self, n: usize, dict: &str, data: &[u8]) -> io::Result<()> {
        let mut body = format!("<< {dict} /Length {} >>\nstream\n", data.len()).into_bytes();
        body.extend_from_slice(data);
        body.extend_from_slice(b"\nendstream");
        self.object(n, &body)
    }

    pub fn add(&mut self, p: &Picture) -> io::Result<()> {
        if self.added == self.pages {
            return Err(io::Error::other("more pictures than pages"));
        }
        let (page, contents, image) = (3 + 3 * self.added, 4 + 3 * self.added, 5 + 3 * self.added);
        self.added += 1;
        let (sw, sh) = shown(p);
        let (w, h) = page_size(sw, sh);
        self.object(
            page,
            format!(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {} {}] /Resources << /XObject << /Im {image} 0 R >> >> /Contents {contents} 0 R >>",
                num(w),
                num(h)
            )
            .as_bytes(),
        )?;
        let m = matrix(p.orientation, w, h).map(num).join(" ");
        self.stream(contents, "", format!("q {m} cm /Im Do Q").as_bytes())?;
        let color = if p.gray { "/DeviceGray" } else { "/DeviceRGB" };
        let dict = |filter: &str| {
            format!(
                "/Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace {color} /BitsPerComponent 8 /Filter {filter}",
                p.width, p.height
            )
        };
        match &p.pixels {
            Pixels::Jpeg(data) => self.stream(image, &dict("/DCTDecode"), data),
            Pixels::Rgb(data) => {
                let expected = p.width as usize * p.height as usize * if p.gray { 1 } else { 3 };
                if data.len() != expected {
                    return Err(io::Error::other("the picture's pixels don't match its size"));
                }
                let mut z = ZlibEncoder::new(Vec::new(), Compression::default());
                z.write_all(data)?;
                self.stream(image, &dict("/FlateDecode"), &z.finish()?)
            }
        }
    }

    /// Writes the page tree and the cross-reference table.
    pub fn finish(mut self) -> io::Result<W> {
        if self.added != self.pages {
            return Err(io::Error::other("fewer pictures than pages"));
        }
        let kids: Vec<String> = (0..self.pages).map(|i| format!("{} 0 R", 3 + 3 * i)).collect();
        self.object(2, format!("<< /Type /Pages /Kids [{}] /Count {} >>", kids.join(" "), self.pages).as_bytes())?;
        let xref = self.pos;
        let mut table = format!("xref\n0 {}\n0000000000 65535 f \n", self.offsets.len() + 1);
        for offset in &self.offsets {
            table.push_str(&format!("{offset:010} 00000 n \n"));
        }
        table.push_str(&format!("trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", self.offsets.len() + 1));
        self.raw(table.as_bytes())?;
        self.out.flush()?;
        Ok(self.out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A JPEG header: SOI, an optional APP1 block, then a frame header.
    fn jpeg(app1: Option<&[u8]>, sof: u8, components: u8) -> Vec<u8> {
        let mut d = vec![0xFF, 0xD8];
        if let Some(body) = app1 {
            d.extend([0xFF, 0xE1]);
            d.extend(((body.len() + 2) as u16).to_be_bytes());
            d.extend_from_slice(body);
        }
        d.extend([0xFF, sof, 0x00, 0x08 + 3 * components, 8, 0x01, 0xE0, 0x02, 0x80, components]);
        d.extend(std::iter::repeat_n(0, 3 * components as usize));
        d.extend([0xFF, 0xDA]);
        d
    }

    /// An EXIF block holding only an orientation.
    fn exif(little: bool, orientation: u16) -> Vec<u8> {
        let u16b = |v: u16| if little { v.to_le_bytes() } else { v.to_be_bytes() };
        let u32b = |v: u32| if little { v.to_le_bytes() } else { v.to_be_bytes() };
        let mut d = b"Exif\0\0".to_vec();
        d.extend_from_slice(if little { b"II" } else { b"MM" });
        d.extend(u16b(42));
        d.extend(u32b(8));
        d.extend(u16b(1));
        d.extend(u16b(0x0112));
        d.extend(u16b(3));
        d.extend(u32b(1));
        d.extend(u16b(orientation));
        d.extend([0, 0]);
        d.extend(u32b(0));
        d
    }

    #[test]
    fn reads_jpeg_headers() {
        assert_eq!(jpeg_info(&jpeg(None, 0xC0, 3)), Some(JpegInfo { width: 640, height: 480, gray: false, orientation: 1 }));
        assert_eq!(jpeg_info(&jpeg(None, 0xC2, 1)).map(|i| i.gray), Some(true));
        assert_eq!(jpeg_info(&jpeg(Some(&exif(true, 6)), 0xC0, 3)).map(|i| i.orientation), Some(6));
        assert_eq!(jpeg_info(&jpeg(Some(&exif(false, 8)), 0xC0, 3)).map(|i| i.orientation), Some(8));
        // A nonsense orientation is ignored.
        assert_eq!(jpeg_info(&jpeg(Some(&exif(true, 40)), 0xC0, 3)).map(|i| i.orientation), Some(1));
        // CMYK, arithmetic coding, not a JPEG, cut short.
        assert_eq!(jpeg_info(&jpeg(None, 0xC0, 4)), None);
        assert_eq!(jpeg_info(&jpeg(None, 0xC9, 3)), None);
        assert_eq!(jpeg_info(b"\x89PNG\r\n"), None);
        assert_eq!(jpeg_info(&jpeg(None, 0xC0, 3)[..8]), None);
    }

    /// Where the matrix puts the picture's corners (unit square, y up).
    fn corners(o: u8) -> Vec<(f64, f64)> {
        let [a, b, c, d, e, f] = matrix(o, 4.0, 3.0);
        [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)].iter().map(|(u, v)| (a * u + c * v + e, b * u + d * v + f)).collect()
    }

    #[test]
    fn orientation_turns_the_corners() {
        // Stored top-left, top-right, bottom-right, bottom-left, on a 4×3 page.
        let (tl, tr, br, bl) = ((0.0, 3.0), (4.0, 3.0), (4.0, 0.0), (0.0, 0.0));
        assert_eq!(corners(1), [tl, tr, br, bl]);
        assert_eq!(corners(2), [tr, tl, bl, br]);
        assert_eq!(corners(3), [br, bl, tl, tr]);
        assert_eq!(corners(4), [bl, br, tr, tl]);
        assert_eq!(corners(5), [tl, bl, br, tr]);
        // 90° clockwise: the stored top-left ends up top-right.
        assert_eq!(corners(6), [tr, br, bl, tl]);
        assert_eq!(corners(7), [br, tr, tl, bl]);
        assert_eq!(corners(8), [bl, tl, tr, br]);
    }

    #[test]
    fn pages_are_a4_sized() {
        assert_eq!(page_size(4000, 3000), (842.0, 631.5));
        assert_eq!(page_size(1000, 2000), (421.0, 842.0));
        assert_eq!(num(631.5), "631.5");
        assert_eq!(num(842.0), "842");
        assert_eq!(num(-0.001), "0");
    }

    #[test]
    fn writes_a_readable_file() {
        let jpg = jpeg(Some(&exif(true, 6)), 0xC0, 3);
        let mut w = Writer::new(Vec::new(), 2).unwrap();
        w.add(&Picture { width: 640, height: 480, gray: false, orientation: 6, pixels: Pixels::Jpeg(jpg.clone()) }).unwrap();
        w.add(&Picture { width: 2, height: 1, gray: false, orientation: 1, pixels: Pixels::Rgb(vec![255, 0, 0, 0, 0, 255]) }).unwrap();
        let pdf = w.finish().unwrap();
        // One char per byte, so offsets into `text` are offsets into the file.
        let text: String = pdf.iter().map(|&b| if b.is_ascii() { b as char } else { '?' }).collect();
        assert!(pdf.starts_with(b"%PDF-1.4\n"));
        assert!(text.ends_with("%%EOF\n"));
        // The JPEG is in there byte for byte; the turned page is portrait.
        assert!(pdf.windows(jpg.len()).any(|w| w == jpg));
        assert!(text.contains("/MediaBox [0 0 631.5 842]"));
        assert!(text.contains("/Kids [3 0 R 6 0 R] /Count 2"));
        // Every cross-reference points at its object.
        let start: usize = text.rsplit("startxref\n").next().unwrap().lines().next().unwrap().parse().unwrap();
        assert!(text[start..].starts_with("xref\n0 9\n"));
        let entries: Vec<usize> = text[start..].lines().skip(3).take(8).map(|l| l[..10].parse().unwrap()).collect();
        for (i, offset) in entries.iter().enumerate() {
            assert!(text[*offset..].starts_with(&format!("{} 0 obj\n", i + 1)), "object {}", i + 1);
        }
    }

    #[test]
    fn refuses_a_wrong_page_count() {
        let pic = || Picture { width: 1, height: 1, gray: true, orientation: 1, pixels: Pixels::Rgb(vec![0]) };
        let mut w = Writer::new(Vec::new(), 1).unwrap();
        w.add(&pic()).unwrap();
        assert!(w.add(&pic()).is_err());
        assert!(Writer::new(Vec::new(), 2).unwrap().finish().is_err());
        let mut w = Writer::new(Vec::new(), 1).unwrap();
        assert!(w.add(&Picture { pixels: Pixels::Rgb(vec![0, 0]), ..pic() }).is_err());
    }
}
