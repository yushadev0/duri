//! PDF → pictures with Windows' own PDF renderer (Windows.Data.Pdf), the one
//! Edge and the Photos app use: nothing to download, no ffmpeg.

use std::io::Read;
use std::path::Path;
use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
use windows::Foundation::{PropertyType, PropertyValue};
use windows::Graphics::Imaging::{BitmapDecoder, BitmapEncoder, BitmapPropertySet, BitmapTypedValue};
use windows::Storage::StorageFile;
use windows::Storage::Streams::{DataReader, IRandomAccessStream, InMemoryRandomAccessStream};
use windows_core::{HSTRING, Interface};

/// HRESULT_FROM_WIN32(ERROR_WRONG_PASSWORD): the PDF needs a password.
const WRONG_PASSWORD: i32 = 0x8007_052B_u32 as i32;

/// Pages are drawn this many times their size at 96 dpi (about 192 dpi),
/// sharp enough to read and print, unless Advanced asks for a width.
pub const DEFAULT_SCALE: f64 = 2.0;
/// The widest page Duri draws, so a huge poster page can't run out of memory.
pub const MAX_WIDTH: u32 = 10_000;

/// The file says it is a PDF. Readers accept the header anywhere in the
/// first kilobyte, so this does too.
pub fn is_pdf(path: &str) -> bool {
    let mut head = [0u8; 1024];
    let Ok(mut file) = std::fs::File::open(path) else { return false };
    let n = file.read(&mut head).unwrap_or(0);
    head[..n].windows(5).any(|w| w == b"%PDF-")
}

pub struct Document {
    doc: PdfDocument,
    pub pages: u32,
}

/// Opens a PDF. Errors are words the UI knows: "protected" (it needs a
/// password) or "unsupported".
pub fn open(path: &str) -> Result<Document, String> {
    let load = || -> windows_core::Result<PdfDocument> {
        // StorageFile wants a full Windows path.
        let full = std::path::absolute(Path::new(path)).map_err(|_| windows_core::Error::empty())?;
        let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(full.as_os_str()))?.join()?;
        PdfDocument::LoadFromFileAsync(&file)?.join()
    };
    let doc = load().map_err(|e| if e.code().0 == WRONG_PASSWORD { "protected" } else { "unsupported" }.to_string())?;
    let pages = doc.PageCount().map_err(|_| "unsupported".to_string())?;
    if pages == 0 {
        return Err("unsupported".into());
    }
    Ok(Document { doc, pages })
}

/// How wide (pixels) to draw a page that is `points_wide` wide at 96 dpi.
pub fn render_width(page_width: f64, wanted: Option<u32>) -> u32 {
    let w = wanted.map(f64::from).unwrap_or(page_width * DEFAULT_SCALE);
    (w.round() as u32).clamp(1, MAX_WIDTH)
}

impl Document {
    /// Draws page `index` (from 0) as a PNG, or as a JPEG at `jpeg_quality`
    /// (0…1). Pages are drawn on white, so JPEG needs no flattening.
    pub fn render(&self, index: u32, width: Option<u32>, jpeg_quality: Option<f32>) -> windows_core::Result<Vec<u8>> {
        let page = self.doc.GetPage(index)?;
        let options = PdfPageRenderOptions::new()?;
        // Only the width: the height follows the page's shape.
        options.SetDestinationWidth(render_width(page.Size()?.Width as f64, width))?;
        options.SetBitmapEncoderId(BitmapEncoder::PngEncoderId()?)?;
        let png = InMemoryRandomAccessStream::new()?;
        page.RenderWithOptionsToStreamAsync(&png, &options)?.join()?;
        let Some(quality) = jpeg_quality else { return read_all(&png.cast()?) };

        // The renderer's own JPEG has a fixed quality: decode and encode again.
        png.Seek(0)?;
        let bitmap = BitmapDecoder::CreateAsync(&png)?.join()?.GetSoftwareBitmapAsync()?.join()?;
        let jpg = InMemoryRandomAccessStream::new()?;
        let props = BitmapPropertySet::new()?;
        let value = BitmapTypedValue::Create(&PropertyValue::CreateSingle(quality)?, PropertyType::Single)?;
        props.Insert(&HSTRING::from("ImageQuality"), &value)?;
        let encoder = BitmapEncoder::CreateWithEncodingOptionsAsync(BitmapEncoder::JpegEncoderId()?, &jpg, &props)?.join()?;
        encoder.SetSoftwareBitmap(&bitmap)?;
        encoder.FlushAsync()?.join()?;
        read_all(&jpg.cast()?)
    }
}

fn read_all(stream: &IRandomAccessStream) -> windows_core::Result<Vec<u8>> {
    let size = stream.Size()? as u32;
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    reader.LoadAsync(size)?.join()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf)?;
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_width_follows_scale_or_choice() {
        // A4 at 96 dpi is 793.7 wide.
        assert_eq!(render_width(793.7, None), 1587);
        assert_eq!(render_width(793.7, Some(1280)), 1280);
        assert_eq!(render_width(50_000.0, None), MAX_WIDTH);
    }

    #[test]
    fn sniffs_the_header() {
        let dir = tempfile::tempdir().unwrap();
        let pdf = dir.path().join("a.bin");
        std::fs::write(&pdf, b"\r\n%PDF-1.7\n...").unwrap();
        let png = dir.path().join("b.pdf");
        std::fs::write(&png, b"\x89PNG\r\n").unwrap();
        assert!(is_pdf(pdf.to_str().unwrap()));
        assert!(!is_pdf(png.to_str().unwrap()));
        assert!(!is_pdf(dir.path().join("missing").to_str().unwrap()));
    }

    /// Draws a PDF that `pdf_write` made, through the real Windows renderer.
    #[test]
    fn renders_a_pdf_duri_wrote() {
        use super::super::pdf_write::{Picture, Pixels, Writer};
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("red.pdf");
        let mut w = Writer::new(Vec::new(), 2).unwrap();
        for _ in 0..2 {
            w.add(&Picture { width: 2, height: 1, gray: false, orientation: 1, pixels: Pixels::Rgb(vec![255, 0, 0, 255, 0, 0]) }).unwrap();
        }
        std::fs::write(&path, w.finish().unwrap()).unwrap();
        let doc = open(path.to_str().unwrap()).unwrap();
        assert_eq!(doc.pages, 2);
        let png = doc.render(1, Some(200), None).unwrap();
        assert!(png.starts_with(b"\x89PNG"));
        let jpg = doc.render(0, Some(200), Some(0.8)).unwrap();
        assert!(jpg.starts_with(&[0xFF, 0xD8]));
        // A picture of the right width, and red.
        let img = image::load_from_memory(&png).unwrap().to_rgb8();
        assert_eq!(img.width(), 200);
        let mid = img.get_pixel(100, img.height() / 2);
        assert!(mid[0] > 200 && mid[1] < 60 && mid[2] < 60, "{mid:?}");
    }
}
