use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer, images};
use icns::{IconFamily, Image, PixelFormat};
use wasm_bindgen::prelude::*;

const TRAY_SIZE: u32 = 256;

#[wasm_bindgen(js_name = decodeTrayPng)]
pub fn decode_tray_png(input: &[u8]) -> Result<Vec<u8>, JsError> {
    validate_container(input)?;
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
    candidates.sort_by_key(|(_, kind)| {
        let size = kind.pixel_width().max(kind.pixel_height());
        (size < TRAY_SIZE, size.abs_diff(TRAY_SIZE))
    });

    let mut first_error = None;
    for (element, kind) in candidates {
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
            Ok(image) => return encode_tray(image),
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

fn validate_container(input: &[u8]) -> Result<(), JsError> {
    // icns allocates element data from the length field before reading it.
    if input.len() < 8 || &input[..4] != b"icns" || chunk_length(input) != input.len() {
        return Err(JsError::new("Invalid ICNS header or file length"));
    }
    let mut remaining = &input[8..];
    while !remaining.is_empty() {
        if remaining.len() < 8 {
            return Err(JsError::new("Truncated ICNS element header"));
        }
        let length = chunk_length(remaining);
        if !(8..=remaining.len()).contains(&length) {
            return Err(JsError::new("Invalid ICNS element length"));
        }
        remaining = &remaining[length..];
    }
    Ok(())
}

fn chunk_length(header: &[u8]) -> usize {
    u32::from_be_bytes(header[4..8].try_into().unwrap()) as usize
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
