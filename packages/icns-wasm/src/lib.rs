use std::cmp::Reverse;

use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer, images};
use icns::{Encoding, IconElement, IconFamily, IconType, Image, PixelFormat};
use wasm_bindgen::prelude::*;

const TRAY_SIZE: u32 = 256;
const MAX_ELEMENTS: usize = 256;

#[wasm_bindgen(js_name = validateIcnsContainer)]
pub fn validate_icns_container(input: &[u8]) -> Result<(), JsError> {
    validate_container(input).map(|_| ())
}

#[wasm_bindgen(js_name = decodeTrayPng)]
pub fn decode_tray_png(input: &[u8]) -> Result<Vec<u8>, JsError> {
    let image = decode_representation(input, |kind| {
        let size = kind.pixel_width().max(kind.pixel_height());
        (size < TRAY_SIZE, size.abs_diff(TRAY_SIZE))
    })?;
    encode_tray(image)
}

#[wasm_bindgen(js_name = decodeIcnsRgba)]
pub fn decode_icns_rgba(input: &[u8]) -> Result<Vec<u8>, JsError> {
    let image = decode_representation(input, |kind| {
        Reverse(kind.pixel_width() * kind.pixel_height())
    })?
    .convert_to(PixelFormat::RGBA);
    // The Node adapter reads two little-endian dimensions followed by RGBA8.
    let mut output = Vec::with_capacity(8 + image.data().len());
    output.extend_from_slice(&image.width().to_le_bytes());
    output.extend_from_slice(&image.height().to_le_bytes());
    output.extend_from_slice(image.data());
    Ok(output)
}

fn decode_representation<K: Ord>(
    input: &[u8],
    sort_key: impl Fn(IconType) -> K,
) -> Result<Image, JsError> {
    if validate_container(input)? > MAX_ELEMENTS {
        return Err(JsError::new("ICNS exceeds the decoder's 256 element limit"));
    }
    let family = IconFamily::read(input)?;

    let mut candidates: Vec<_> = family
        .elements
        .iter()
        .filter_map(|element| {
            let kind = element.icon_type()?;
            (!kind.is_mask()).then_some((element, kind))
        })
        .collect();
    // Stable sort preserves file order for equal physical sizes.
    candidates.sort_by_key(|(_, kind)| sort_key(*kind));

    let mut first_error = None;
    for (element, kind) in candidates {
        if let Err(error) = check_embedded_dimensions(element, kind) {
            first_error.get_or_insert_with(|| format!("{}: {error}", element.ostype));
            continue;
        }
        let decoded = if let Some(mask_type) = kind.mask_type() {
            let Some(mask) = family
                .elements
                .iter()
                .find(|e| e.ostype == mask_type.ostype())
            else {
                continue;
            };
            element.decode_image_with_mask(mask)
        } else {
            element.decode_image()
        };
        match decoded {
            Ok(image) => return Ok(image),
            Err(error) => {
                first_error.get_or_insert_with(|| format!("{}: {error}", element.ostype));
            }
        }
    }

    Err(JsError::new(&match first_error {
        Some(error) => format!("ICNS has no decodable representation ({error})"),
        None => "ICNS has no complete supported representation".into(),
    }))
}

fn validate_container(input: &[u8]) -> Result<usize, JsError> {
    // icns allocates element data from the length field before reading it.
    if input.len() < 8 || &input[..4] != b"icns" || chunk_length(input) != input.len() {
        return Err(JsError::new("Invalid ICNS header or file length"));
    }
    let mut remaining = &input[8..];
    let mut elements = 0;
    while !remaining.is_empty() {
        if remaining.len() < 8 {
            return Err(JsError::new("Truncated ICNS element header"));
        }
        let length = chunk_length(remaining);
        if !(8..=remaining.len()).contains(&length) {
            return Err(JsError::new("Invalid ICNS element length"));
        }
        remaining = &remaining[length..];
        elements += 1;
    }
    Ok(elements)
}

fn chunk_length(header: &[u8]) -> usize {
    u32::from_be_bytes(header[4..8].try_into().unwrap()) as usize
}

fn check_embedded_dimensions(element: &IconElement, kind: IconType) -> Result<(), String> {
    if !matches!(kind.encoding(), Encoding::ARGB | Encoding::JP2PNG) {
        return Ok(());
    }
    let data = &element.data;
    let dimensions = if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        let header = data.get(16..24).ok_or("Truncated embedded PNG header")?;
        (
            u32::from_be_bytes(header[..4].try_into().unwrap()),
            u32::from_be_bytes(header[4..].try_into().unwrap()),
        )
    } else if data.starts_with(b"\0\0\0\x0cjP  \r\n\x87\n") {
        let image = hayro_jpeg2000::Image::new(data, &hayro_jpeg2000::DecodeSettings::default())
            .map_err(|error| error.to_string())?;
        (image.width(), image.height())
    } else {
        return Ok(());
    };

    // The ICNS tag defines the allowed dimensions, including Retina sizes.
    // Check embedded metadata before the decoder allocates the pixel buffer.
    if dimensions != (kind.pixel_width(), kind.pixel_height()) {
        return Err("embedded image dimensions do not match the ICNS representation".into());
    }
    Ok(())
}

fn encode_tray(image: Image) -> Result<Vec<u8>, JsError> {
    let source = image.convert_to(PixelFormat::RGBA);
    let tray = if source.width() == TRAY_SIZE && source.height() == TRAY_SIZE {
        source
    } else {
        let longest_edge = source.width().max(source.height());
        let width = (source.width() * TRAY_SIZE / longest_edge).max(1);
        let height = (source.height() * TRAY_SIZE / longest_edge).max(1);
        let source = images::Image::from_vec_u8(
            source.width(),
            source.height(),
            source.into_data().into_vec(),
            PixelType::U8x4,
        )?;
        let mut resized = images::Image::new(width, height, PixelType::U8x4);
        let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Bilinear));
        Resizer::new().resize(&source, &mut resized, &options)?;

        let mut tray = Image::new(PixelFormat::RGBA, TRAY_SIZE, TRAY_SIZE);
        let stride = (TRAY_SIZE * 4) as usize;
        let x_offset = ((TRAY_SIZE - width) / 2 * 4) as usize;
        let y_offset = ((TRAY_SIZE - height) / 2) as usize;
        for (row, pixels) in resized
            .buffer()
            .chunks_exact((width * 4) as usize)
            .enumerate()
        {
            let start = (y_offset + row) * stride + x_offset;
            tray.data_mut()[start..start + pixels.len()].copy_from_slice(pixels);
        }
        tray
    };
    let mut png = Vec::new();
    tray.write_png(&mut png)?;
    Ok(png)
}
