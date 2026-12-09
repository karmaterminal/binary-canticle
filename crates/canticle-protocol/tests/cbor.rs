use canticle_protocol::cbor::{Error, Key, MAX_BYTES, Value, decode, encode};

#[test]
fn supported_values_round_trip_in_shortest_form() {
    for value in [
        Value::Unsigned(0),
        Value::Unsigned(23),
        Value::Unsigned(24),
        Value::Unsigned(255),
        Value::Unsigned(256),
        Value::Unsigned(65535),
        Value::Unsigned(65536),
        Value::Unsigned(u64::from(u32::MAX)),
        Value::Unsigned(u64::from(u32::MAX) + 1),
        Value::Unsigned(u64::MAX),
        Value::Negative(0),
        Value::Negative(u64::MAX),
        Value::Bytes(&[0; 30]),
        Value::Text("é"),
        Value::Array(vec![Value::Bool(true), Value::Bool(false), Value::Null]),
    ] {
        let bytes = encode(&value).unwrap();
        assert_eq!(decode(&bytes).unwrap(), value);
    }
    assert_eq!(encode(&Value::Unsigned(24)).unwrap(), [0x18, 24]);
    assert_eq!(encode(&Value::Negative(0)).unwrap(), [0x20]);
}

#[test]
fn key_order_is_bytewise_and_duplicates_are_refused() {
    let value = Value::Map(vec![
        (Key::Negative(0), Value::Unsigned(0)),
        (Key::Text("aa"), Value::Unsigned(0)),
        (Key::Unsigned(24), Value::Unsigned(0)),
        (Key::Text("z"), Value::Unsigned(0)),
    ]);
    let core = [0xa4, 0x18, 0x18, 0, 0x20, 0, 0x61, b'z', 0, 0x62, b'a', b'a', 0];
    assert_eq!(encode(&value).unwrap(), core);
    assert_eq!(encode(&decode(&core).unwrap()).unwrap(), core);
    assert_eq!(
        decode(&[0xa2, 0x20, 0, 0x18, 0x18, 0]),
        Err(Error::MapKeyOrder)
    );
    assert_eq!(decode(&[0xa2, 1, 0, 1, 0]), Err(Error::MapKeyOrder));
    let duplicate = Value::Map(vec![(Key::Text("a"), Value::Null), (Key::Text("a"), Value::Bool(true))]);
    assert_eq!(encode(&duplicate), Err(Error::DuplicateKey));
}

#[test]
fn malformed_or_unsupported_values_are_refused() {
    let cases: &[(&[u8], Error)] = &[
        (&[], Error::Truncated),
        (&[0x1a, 0, 0], Error::Truncated),
        (&[0x5b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], Error::Truncated),
        (&[0x18, 1], Error::NonShortest),
        (&[0x58, 0], Error::NonShortest),
        (&[0x9f, 0xff], Error::IndefiniteLength),
        (&[0x1c], Error::ReservedAdditionalInfo),
        (&[0xc1, 0], Error::Tag),
        (&[0xf9, 0x3c, 0], Error::FloatOrSimple),
        (&[0xf7], Error::FloatOrSimple),
        (&[0x62, 0xff, 0xfe], Error::BadUtf8),
        (&[0xa1, 0xf4, 0], Error::MapKeyType),
        (&[0xa1, 0xf6, 0], Error::MapKeyType),
        (&[0xa1, 0x40, 0], Error::MapKeyType),
        (&[0xa1, 0x80, 0], Error::MapKeyType),
        (&[0xa1, 0xa0, 0], Error::MapKeyType),
        (&[0xa1, 1, 0xa1, 0xf5, 0], Error::MapKeyType),
        (&[1, 2], Error::TrailingBytes),
    ];
    for &(bytes, error) in cases {
        assert_eq!(decode(bytes), Err(error), "{bytes:02x?}");
    }
}

#[test]
fn entry_depth_and_byte_caps_have_valid_edges() {
    let depth_edge = [0x81, 0x81, 0x81, 0x81, 0];
    assert_eq!(
        encode(&decode(&depth_edge).unwrap()).unwrap(),
        depth_edge
    );
    assert_eq!(decode(&[0x81, 0x81, 0x81, 0x81, 0x80]), Err(Error::Depth));
    let entries = [vec![0x98, 32], vec![0; 32]].concat();
    assert_eq!(encode(&decode(&entries).unwrap()).unwrap(), entries);
    assert_eq!(decode(&[0x98, 33]), Err(Error::TooManyEntries));
    assert_eq!(encode(&Value::Array(vec![Value::Null; 33])), Err(Error::TooManyEntries));
    let bytes = [0; MAX_BYTES - 3];
    let encoded = encode(&Value::Bytes(&bytes)).unwrap();
    assert_eq!(encoded.len(), MAX_BYTES);
    assert_eq!(decode(&encoded), Ok(Value::Bytes(&bytes)));
    assert_eq!(decode(&[0; MAX_BYTES + 1]), Err(Error::Oversize));
    assert_eq!(encode(&Value::Bytes(&[0; MAX_BYTES - 2])), Err(Error::Oversize));
}
