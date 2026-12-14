//! The cover's accent colour for the phone, which has no canvas to work it
//! out. Same rule as the island's (`src/apps/music/accent.ts`): weight vivid,
//! mid-lightness pixels, then lift the colour into a band that reads on black.
//! Sent as #rrggbb, which every React Native version understands.

use base64::Engine;
use windows::Graphics::Imaging::{
    BitmapAlphaMode, BitmapDecoder, BitmapInterpolationMode, BitmapPixelFormat, BitmapTransform, ColorManagementMode,
    ExifOrientationMode,
};
use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

const SIZE: u32 = 24;
pub const NEUTRAL: &str = "#e0e0e0";

/// Accent of a `data:image/...;base64,` URL; None if it can't be read.
pub fn of_data_url(url: &str) -> Option<String> {
    let b64 = url.split_once(";base64,")?.1;
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    let rgba = pixels(&bytes).ok()?;
    Some(accent(&rgba))
}

/// The picture shrunk to 24×24, as RGBA.
fn pixels(bytes: &[u8]) -> windows::core::Result<Vec<u8>> {
    let stream = InMemoryRandomAccessStream::new()?;
    let writer = DataWriter::CreateDataWriter(&stream)?;
    writer.WriteBytes(bytes)?;
    writer.StoreAsync()?.join()?;
    writer.DetachStream()?;
    stream.Seek(0)?;
    let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
    let transform = BitmapTransform::new()?;
    transform.SetScaledWidth(SIZE)?;
    transform.SetScaledHeight(SIZE)?;
    transform.SetInterpolationMode(BitmapInterpolationMode::Linear)?;
    let data = decoder
        .GetPixelDataTransformedAsync(
            BitmapPixelFormat::Rgba8,
            BitmapAlphaMode::Ignore,
            &transform,
            ExifOrientationMode::IgnoreExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )?
        .join()?;
    Ok(data.DetachPixelData()?.to_vec())
}

fn hsl(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let (r, g, b) = (r / 255.0, g / 255.0, b / 255.0);
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if max == min {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    (h * 60.0, s, l)
}

fn hex(h: f64, s: f64, l: f64) -> String {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;
    let (r, g, b) = match h as u32 {
        0..60 => (c, x, 0.0),
        60..120 => (x, c, 0.0),
        120..180 => (0.0, c, x),
        180..240 => (0.0, x, c),
        240..300 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let byte = |v: f64| ((v + m) * 255.0).round().clamp(0.0, 255.0) as u8;
    format!("#{:02x}{:02x}{:02x}", byte(r), byte(g), byte(b))
}

/// `islandAccent`: lightness into 58–74 %, saturation at least 55 %, grey stays neutral.
fn island_accent(r: f64, g: f64, b: f64) -> String {
    let (h, s, l) = hsl(r, g, b);
    if s < 0.14 {
        return NEUTRAL.into();
    }
    // Rounded like the island's hsl() string, so both pick the same colour.
    let sat = (s.max(0.55) * 100.0).round() / 100.0;
    let light = (l.clamp(0.58, 0.74) * 100.0).round() / 100.0;
    hex(h.round() % 360.0, sat, light)
}

fn accent(rgba: &[u8]) -> String {
    let (mut wr, mut wg, mut wb, mut wt) = (0.0, 0.0, 0.0, 0.0);
    let (mut ar, mut ag, mut ab) = (0.0, 0.0, 0.0);
    let n = (rgba.len() / 4).max(1) as f64;
    for p in rgba.as_chunks::<4>().0 {
        let (r, g, b) = (p[0] as f64, p[1] as f64, p[2] as f64);
        ar += r;
        ag += g;
        ab += b;
        let (_, s, l) = hsl(r, g, b);
        let w = s * (1.0 - (l - 0.5).abs() * 1.8).max(0.0);
        wr += r * w;
        wg += g * w;
        wb += b * w;
        wt += w;
    }
    if wt < n * 0.02 {
        return island_accent(ar / n, ag / n, ab / n);
    }
    island_accent(wr / wt, wg / wt, wb / wt)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_island() {
        // music.test.ts: islandAccent(80, 0, 0) is hsl(0 100% 58%).
        assert_eq!(island_accent(80.0, 0.0, 0.0), "#ff2929");
        assert_eq!(island_accent(120.0, 120.0, 125.0), NEUTRAL);
        assert_eq!(hex(120.0, 1.0, 0.5), "#00ff00");
        assert_eq!(hex(240.0, 1.0, 0.5), "#0000ff");
    }

    #[test]
    fn reads_a_real_picture() {
        // A 2×2 PNG, all #3366cc.
        let png = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMwTjtjnHaGAUIBACS2BZU4w3+7AAAAAElFTkSuQmCC";
        let got = of_data_url(&format!("data:image/png;base64,{png}")).expect("decodes");
        // h 220, s 60 %, l 50 % lifted to 58 %.
        assert_eq!(got, hex(220.0, 0.6, 0.58));
        assert!(of_data_url("data:image/png;base64,bm90IGFuIGltYWdl").is_none());
    }
}
