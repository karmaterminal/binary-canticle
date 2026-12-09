use std::cmp::Ordering;
use std::{fmt, str};

use crate::frame::{HEADER_LEN, MAX_FRAME, SIGNATURE_LEN};

pub const MAX_BYTES: usize = MAX_FRAME - HEADER_LEN - SIGNATURE_LEN;
pub const MAX_DEPTH: usize = 4;
pub const MAX_ENTRIES: usize = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Key<'a> {
    Unsigned(u64),
    Negative(u64),
    Text(&'a str),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Value<'a> {
    Unsigned(u64),
    Negative(u64),
    Bytes(&'a [u8]),
    Text(&'a str),
    Array(Vec<Value<'a>>),
    Map(Vec<(Key<'a>, Value<'a>)>),
    Bool(bool),
    Null,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    Truncated,
    Oversize,
    NonShortest,
    IndefiniteLength,
    ReservedAdditionalInfo,
    FloatOrSimple,
    Tag,
    MapKeyOrder,
    DuplicateKey,
    MapKeyType,
    BadUtf8,
    Depth,
    TooManyEntries,
    TrailingBytes,
}

impl Error {
    pub const fn code(self) -> &'static str {
        match self {
            Self::Truncated => "truncated",
            Self::Oversize => "oversize",
            Self::NonShortest => "non-shortest",
            Self::IndefiniteLength => "indefinite-length",
            Self::ReservedAdditionalInfo => "reserved-additional-info",
            Self::FloatOrSimple => "float-or-simple",
            Self::Tag => "tag",
            Self::MapKeyOrder => "map-key-order",
            Self::DuplicateKey => "duplicate-key",
            Self::MapKeyType => "map-key-type",
            Self::BadUtf8 => "bad-utf8",
            Self::Depth => "depth",
            Self::TooManyEntries => "too-many-entries",
            Self::TrailingBytes => "trailing-bytes",
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output.write_str(self.code())
    }
}

impl std::error::Error for Error {}

pub fn decode(bytes: &[u8]) -> Result<Value<'_>, Error> {
    if bytes.len() > MAX_BYTES {
        return Err(Error::Oversize);
    }
    let mut reader = Reader { bytes, position: 0 };
    let value = reader.value(0)?;
    if reader.position != bytes.len() {
        return Err(Error::TrailingBytes);
    }
    Ok(value)
}

struct Reader<'a> {
    bytes: &'a [u8],
    position: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, size: u64) -> Result<&'a [u8], Error> {
        let size = usize::try_from(size).map_err(|_| Error::Truncated)?;
        let end = self.position.checked_add(size).ok_or(Error::Truncated)?;
        let bytes = self.bytes.get(self.position..end).ok_or(Error::Truncated)?;
        self.position = end;
        Ok(bytes)
    }

    fn head(&mut self) -> Result<(u8, u64), Error> {
        let initial = self.take(1)?[0];
        let major = initial >> 5;
        let info = initial & 31;
        match major {
            6 => return Err(Error::Tag),
            7 if !matches!(info, 20..=22) => return Err(Error::FloatOrSimple),
            _ => {}
        }
        let (width, minimum) = match info {
            0..=23 => return Ok((major, u64::from(info))),
            24 => (1, 24),
            25 => (2, 1 << 8),
            26 => (4, 1 << 16),
            27 => (8, 1 << 32),
            31 => return Err(Error::IndefiniteLength),
            _ => return Err(Error::ReservedAdditionalInfo),
        };
        let mut buffer = [0; 8];
        buffer[8 - width..].copy_from_slice(self.take(width as u64)?);
        let argument = u64::from_be_bytes(buffer);
        if argument < minimum {
            return Err(Error::NonShortest);
        }
        Ok((major, argument))
    }

    fn value(&mut self, depth: usize) -> Result<Value<'a>, Error> {
        let (major, argument) = self.head()?;
        match major {
            0 => Ok(Value::Unsigned(argument)),
            1 => Ok(Value::Negative(argument)),
            2 => Ok(Value::Bytes(self.take(argument)?)),
            3 => str::from_utf8(self.take(argument)?)
                .map(Value::Text)
                .map_err(|_| Error::BadUtf8),
            4 | 5 => {
                container(depth, argument)?;
                if major == 4 {
                    let mut values = Vec::new();
                    for _ in 0..argument {
                        values.push(self.value(depth + 1)?);
                    }
                    Ok(Value::Array(values))
                } else {
                    self.map(depth, argument)
                }
            }
            7 if argument == 22 => Ok(Value::Null),
            7 => Ok(Value::Bool(argument == 21)),
            _ => Err(Error::Tag),
        }
    }

    fn map(&mut self, depth: usize, count: u64) -> Result<Value<'a>, Error> {
        let mut entries = Vec::new();
        let mut previous: Option<&[u8]> = None;
        for _ in 0..count {
            let start = self.position;
            let value = self.value(depth + 1)?;
            let raw_key = &self.bytes[start..self.position];
            if previous.is_some_and(|prior| raw_key <= prior) {
                return Err(Error::MapKeyOrder);
            }
            previous = Some(raw_key);
            let key = match value {
                Value::Unsigned(value) => Key::Unsigned(value),
                Value::Negative(value) => Key::Negative(value),
                Value::Text(value) => Key::Text(value),
                _ => return Err(Error::MapKeyType),
            };
            entries.push((key, self.value(depth + 1)?));
        }
        Ok(Value::Map(entries))
    }
}

fn container(depth: usize, count: u64) -> Result<(), Error> {
    if depth >= MAX_DEPTH {
        return Err(Error::Depth);
    }
    if count > MAX_ENTRIES as u64 {
        return Err(Error::TooManyEntries);
    }
    Ok(())
}

pub fn encode(value: &Value<'_>) -> Result<Vec<u8>, Error> {
    let mut writer = Writer(Vec::new());
    writer.value(value, 0)?;
    Ok(writer.0)
}

fn key_order(left: Key<'_>, right: Key<'_>) -> Ordering {
    match (left, right) {
        (Key::Unsigned(left), Key::Unsigned(right))
        | (Key::Negative(left), Key::Negative(right)) => left.cmp(&right),
        (Key::Text(left), Key::Text(right)) => {
            left.len().cmp(&right.len()).then_with(|| left.cmp(right))
        }
        (Key::Unsigned(_), _) | (Key::Negative(_), Key::Text(_)) => Ordering::Less,
        _ => Ordering::Greater,
    }
}

struct Writer(Vec<u8>);

impl Writer {
    fn append(&mut self, bytes: &[u8]) -> Result<(), Error> {
        if bytes.len() > MAX_BYTES - self.0.len() {
            return Err(Error::Oversize);
        }
        self.0.extend_from_slice(bytes);
        Ok(())
    }

    fn head(&mut self, major: u8, argument: u64) -> Result<(), Error> {
        let (info, width) = match argument {
            0..=23 => return self.append(&[(major << 5) | argument as u8]),
            24..=0xff => (24, 1),
            0x100..=0xffff => (25, 2),
            0x10000..=0xffffffff => (26, 4),
            _ => (27, 8),
        };
        self.append(&[(major << 5) | info])?;
        self.append(&argument.to_be_bytes()[8 - width..])
    }

    fn string(&mut self, major: u8, bytes: &[u8]) -> Result<(), Error> {
        self.head(major, bytes.len() as u64)?;
        self.append(bytes)
    }

    fn value(&mut self, value: &Value<'_>, depth: usize) -> Result<(), Error> {
        match value {
            Value::Unsigned(value) => self.head(0, *value),
            Value::Negative(value) => self.head(1, *value),
            Value::Bytes(bytes) => self.string(2, bytes),
            Value::Text(text) => self.string(3, text.as_bytes()),
            Value::Bool(value) => self.append(&[if *value { 0xf5 } else { 0xf4 }]),
            Value::Null => self.append(&[0xf6]),
            Value::Array(values) => {
                container(depth, values.len() as u64)?;
                self.head(4, values.len() as u64)?;
                for value in values {
                    self.value(value, depth + 1)?;
                }
                Ok(())
            }
            Value::Map(entries) => {
                container(depth, entries.len() as u64)?;
                let mut sorted: Vec<_> = entries.iter().collect();
                sorted.sort_unstable_by(|left, right| key_order(left.0, right.0));
                if sorted.windows(2).any(|pair| pair[0].0 == pair[1].0) {
                    return Err(Error::DuplicateKey);
                }
                self.head(5, entries.len() as u64)?;
                for (key, value) in sorted {
                    match key {
                        Key::Unsigned(key) => self.head(0, *key)?,
                        Key::Negative(key) => self.head(1, *key)?,
                        Key::Text(key) => self.string(3, key.as_bytes())?,
                    }
                    self.value(value, depth + 1)?;
                }
                Ok(())
            }
        }
    }
}
