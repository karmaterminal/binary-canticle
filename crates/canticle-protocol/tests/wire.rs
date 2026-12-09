use canticle_protocol::cbor::{self, Key, Value};
use canticle_protocol::{
    FrameMetadata, KeyId, Kind, MAX_DATAGRAM, MAX_FRAME, Reason, TimeCheck, VerifierKey, key_id,
    stream_id, valid_station_name, verify_frame,
};
use ed25519_dalek::{Signer, SigningKey};
use serde_json::Value as Json;
use sha2::{Digest, Sha256};

const FIXTURE: &[u8] =
    include_bytes!("../../../prototype/canticle-station/vectors/frame-v2-candidates.json");
const FIXTURE_DIGEST: &str = "9b6a1eda96cfa68105a538d3a8013dfca9bbe786db347bd24965bcb1cabfb2f0";
const DOMAIN: &[u8] = b"binary-canticle/frame/v2\0";

fn fixture() -> Json {
    serde_json::from_slice(FIXTURE).unwrap()
}

fn hex_array<const LEN: usize>(value: &Json) -> [u8; LEN] {
    let mut bytes = [0; LEN];
    hex::decode_to_slice(value.as_str().unwrap(), &mut bytes).unwrap();
    bytes
}

fn vector(fixture: &Json, name: &str) -> Vec<u8> {
    let case = fixture["parse"].as_array().unwrap().iter().find(|case| case["name"] == name).unwrap();
    hex::decode(case["datagram_hex"].as_str().unwrap()).unwrap()
}

fn check(now_ms: u64, clock_offset_ms: i64) -> Option<TimeCheck> {
    Some(TimeCheck { now_ms, clock_offset_ms })
}

fn test_signer(fixture: &Json) -> SigningKey {
    SigningKey::from_bytes(&hex_array(&fixture["keys"]["test1"]["secret"]))
}

fn signed(signer: &SigningKey, kind: Kind, id: KeyId, cbor: &[u8], domain: &[u8]) -> Vec<u8> {
    let mut frame = vec![b'B', b'C', 2, kind as u8];
    frame.extend_from_slice(&id);
    frame.extend_from_slice(cbor);
    let message = [domain, &frame].concat();
    frame.extend_from_slice(&signer.sign(&message).to_bytes());
    frame
}

fn map<'a>(fields: impl IntoIterator<Item = (u64, Value<'a>)>) -> Value<'a> {
    Value::Map(fields.into_iter().map(|(key, value)| (Key::Unsigned(key), value)).collect())
}

fn item<'a>(issued: u64, expiry: u64) -> Vec<(u64, Value<'a>)> {
    use Value::{Bytes, Unsigned};
    vec![
        (1, Unsigned(1)),
        (2, Unsigned(1)),
        (3, Unsigned(1)),
        (4, Unsigned(issued)),
        (5, Unsigned(expiry)),
        (6, Unsigned(1)),
        (7, Unsigned(1)),
        (8, Bytes(b"synthetic")),
        (11, Unsigned(0)),
        (13, Unsigned(1)),
    ]
}

fn beacon(wallclock_ms: u64) -> Vec<(u64, Value<'static>)> {
    use Value::{Array, Text, Unsigned};
    vec![
        (1, Unsigned(1)),
        (2, Unsigned(1)),
        (3, Unsigned(wallclock_ms)),
        (4, Unsigned(1000)),
        (5, Text("p")),
        (6, Array(vec![])),
        (8, Unsigned(16_000)),
    ]
}

fn stream_entry(head: u64, trail: u64) -> Vec<Value<'static>> {
    [1, head, trail, 2, 5000, 5000, 60, 300, 4000]
        .into_iter()
        .map(Value::Unsigned)
        .collect()
}

fn replace_field<'a>(fields: &mut Vec<(u64, Value<'a>)>, code: u64, value: Value<'a>) {
    fields.retain(|(key, _)| *key != code);
    fields.push((code, value));
}

fn sign_fields(signer: &SigningKey, kind: Kind, fields: Vec<(u64, Value<'_>)>) -> Vec<u8> {
    let raw_map = cbor::encode(&map(fields)).unwrap();
    signed(signer, kind, key_id(signer.verifying_key().as_bytes()), &raw_map, DOMAIN)
}

#[test]
fn unchanged_parse_candidates_match_the_pinned_oracle() {
    assert_eq!(hex::encode(Sha256::digest(FIXTURE)), FIXTURE_DIGEST);
    let fixture = fixture();
    let key = VerifierKey::from_bytes(&hex_array(&fixture["keys"]["test1"]["public"])).unwrap();
    let time = check(fixture["now_ms"].as_u64().unwrap(), 0);
    let mut out_of_scope = Vec::new();
    let mut checked = 0;
    for case in fixture["parse"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let expected = case["expect"].as_str().unwrap();
        if name == "revoked-key" {
            assert_eq!(expected, "revoked-key");
            out_of_scope.push(name);
            let bytes = hex::decode(case["datagram_hex"].as_str().unwrap()).unwrap();
            assert_eq!(verify_frame(&bytes, &key, time).unwrap_err().reason, Reason::UnknownKey);
            continue;
        }
        let bytes = hex::decode(case["datagram_hex"].as_str().unwrap()).unwrap();
        let actual = match verify_frame(&bytes, &key, time) {
            Ok(frame) => {
                assert_eq!(frame.raw(), bytes.as_slice());
                assert_eq!(frame.key_id(), key.key_id());
                let raw_map = &bytes[12..bytes.len() - 64];
                assert_eq!(cbor::encode(&cbor::decode(raw_map).unwrap()).unwrap(), raw_map);
                "accept"
            }
            Err(reject) => reject.reason.code(),
        };
        assert_eq!(actual, expected, "{name}");
        checked += 1;
    }
    assert_eq!(out_of_scope, ["revoked-key"]);
    assert_eq!(checked, 33);
}

#[test]
fn identity_and_metadata_follow_the_wire_and_name_rules() {
    let fixture = fixture();
    let public = hex_array(&fixture["keys"]["test1"]["public"]);
    let key = VerifierKey::from_bytes(&public).unwrap();
    assert_eq!(key_id(&public), hex_array::<8>(&fixture["keys"]["test1"]["key_id"]));
    assert_eq!(key.key_id(), key_id(&public));
    assert_eq!(stream_id("chatter").unwrap(), 0x1ab3c589);
    assert!(valid_station_name("lens-2"));
    assert!(!valid_station_name("lens.threat"));
    assert!(stream_id("a.b-c.d2.e").is_ok());
    for name in ["", "a..b", "Chatter", "a.b.c.d.e", "a\n", "é", "a.1", "a_b"] {
        assert!(stream_id(name).is_err(), "{name:?}");
    }
    let segment = "a".repeat(31);
    assert!(stream_id(&format!("{segment}.{}.a", &segment[..30])).is_ok());
    assert!(stream_id(&format!("{segment}.{segment}.a")).is_err());
    assert!(stream_id(&"a".repeat(32)).is_err());

    let named_item = vector(&fixture, "valid-item-named-stream");
    let item_frame = verify_frame(&named_item, &key, None).unwrap();
    assert!(matches!(item_frame.metadata(), FrameMetadata::Item { epoch: 1, stream_id: 0x1ab3c589, seq: 1, class: 1, .. }));
    assert_eq!(item_frame.inline_body(), Some(b"hello, station".as_slice()));
    let pluck = vector(&fixture, "rfc-vector-2-pluck");
    assert!(matches!(verify_frame(&pluck, &key, None).unwrap().metadata(), FrameMetadata::Pluck { target_seq: 1, seq: 2, .. }));
    let beacon = vector(&fixture, "valid-beacon");
    let beacon = verify_frame(&beacon, &key, None).unwrap();
    assert!(matches!(beacon.metadata(), FrameMetadata::Beacon { epoch: 1, bseq: 1, .. }));
    assert!(beacon.inline_body().is_none());
}

#[test]
fn verification_uses_exact_signed_bytes_and_pure_domain_separated_ed25519() {
    let fixture = fixture();
    let key = VerifierKey::from_bytes(&hex_array(&fixture["keys"]["test1"]["public"])).unwrap();
    let wrong = VerifierKey::from_bytes(&hex_array(&fixture["keys"]["test2"]["public"])).unwrap();
    let bytes = vector(&fixture, "unknown-extension-key-ignored");
    let frame = verify_frame(&bytes, &key, None).unwrap();
    assert!(frame.core_field(40).is_none());
    let mut tampered = bytes.clone();
    let extension_payload = tampered.len() - 64 - 1;
    assert_eq!(tampered[extension_payload], b'x');
    tampered[extension_payload] = b'y';
    assert_eq!(verify_frame(&tampered, &key, None).unwrap_err().reason, Reason::BadSignature);
    assert_eq!(verify_frame(&bytes, &wrong, None).unwrap_err().reason, Reason::UnknownKey);

    let signer = test_signer(&fixture);
    let raw_map = &bytes[12..bytes.len() - 64];
    for domain in [b"".as_slice(), b"binary-canticle/frame/v2".as_slice()] {
        let wrong_domain = signed(&signer, Kind::Item, key.key_id(), raw_map, domain);
        assert_eq!(verify_frame(&wrong_domain, &key, None).unwrap_err().reason, Reason::BadSignature);
    }
    let noncanonical_s = vector(&fixture, "non-canonical-s");
    let error = verify_frame(&noncanonical_s, &key, None).unwrap_err();
    assert_eq!((error.reason, error.detail), (Reason::BadSignature, "non-canonical S"));
    let mut identity = [0; 32];
    identity[0] = 1;
    assert!(matches!(VerifierKey::from_bytes(&identity), Err(error) if error.reason == Reason::InvalidPublicKey));
    assert!(matches!(VerifierKey::from_bytes(&[0xff; 32]), Err(error) if error.reason == Reason::InvalidPublicKey));
}

#[test]
fn header_cheap_checks_have_oracle_precedence() {
    let fixture = fixture();
    let key = VerifierKey::from_bytes(&hex_array(&fixture["keys"]["test1"]["public"])).unwrap();
    let valid = vector(&fixture, "rfc-vector-1-item");
    for length in 0..77 {
        assert_eq!(verify_frame(&valid[..length], &key, None).unwrap_err().reason, Reason::Short);
    }
    for (index, byte, reason) in [
        (0, b'Z', Reason::BadMagic),
        (2, 1, Reason::BadVersion),
        (3, 0x80, Reason::UnsupportedKind),
        (4, 0, Reason::UnknownKey),
    ] {
        let mut bytes = valid.clone();
        bytes[index] = byte;
        assert_eq!(verify_frame(&bytes, &key, None).unwrap_err().reason, reason);
    }
    let mut bytes = valid;
    bytes.resize(MAX_FRAME + 1, 0);
    bytes[3] = 0;
    assert_eq!(verify_frame(&bytes, &key, None).unwrap_err().reason, Reason::UnsupportedKind);
    bytes[3] = 1;
    bytes[4] = 0;
    assert_eq!(verify_frame(&bytes, &key, None).unwrap_err().reason, Reason::Oversize);
    bytes.resize(MAX_DATAGRAM + 1, 0);
    bytes[0] = b'Z';
    assert_eq!(verify_frame(&bytes, &key, None).unwrap_err().reason, Reason::Oversize);
}

#[test]
fn canonical_frame_size_boundary_has_a_valid_signed_edge() {
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let raw_with_body = |body: &[u8]| {
        let mut fields = item(1000, 2000);
        fields.retain(|(key, _)| *key != 8);
        fields.push((8, Value::Bytes(body)));
        cbor::encode(&map(fields)).unwrap()
    };
    let baseline = raw_with_body(&[0; 256]);
    let body = vec![0; 256 + cbor::MAX_BYTES - baseline.len()];
    let raw_map = raw_with_body(&body);
    let mut bytes = signed(&signer, Kind::Item, key.key_id(), &raw_map, DOMAIN);
    assert_eq!(bytes.len(), MAX_FRAME);
    assert_eq!(
        verify_frame(&bytes, &key, None).unwrap().inline_body(),
        Some(body.as_slice())
    );
    bytes.push(0);
    assert_eq!(
        verify_frame(&bytes, &key, None).unwrap_err().reason,
        Reason::Oversize
    );
}

#[test]
fn invalid_raw_cbor_is_refused_before_signature_or_field_processing() {
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let cases: &[(&[u8], Reason, &str)] = &[
        (&[0xa1], Reason::BadCbor, "truncated"),
        (&[0xa2, 1, 0, 1, 0], Reason::NonDeterministic, "map-key-order"),
        (&[0xbf, 0xff], Reason::NonDeterministic, "indefinite-length"),
        (&[0xa1, 1, 0x61, 0xff], Reason::BadCbor, "bad-utf8"),
        (&[0xa1, 0x60, 0], Reason::BadCbor, "top level must be an integer-keyed map"),
        (&[0xa0, 0], Reason::BadCbor, "trailing-bytes"),
    ];
    for &(raw, reason, detail) in cases {
        let frame = signed(&signer, Kind::Item, key.key_id(), raw, DOMAIN);
        let error = verify_frame(&frame, &key, None).unwrap_err();
        assert_eq!((error.reason, error.detail), (reason, detail));
    }
}

#[test]
fn item_and_pluck_validate_fields_even_with_a_valid_signature() {
    use Value::{Array, Bool, Bytes, Negative, Null, Text, Unsigned};
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let cases = [
        (0, Array(vec![Unsigned(18)]), None),
        (0, Array(vec![Negative(0)]), Some(Reason::CritUnknown)),
        (0, Array(vec![Unsigned(40), Bool(false)]), Some(Reason::BadField)),
        (1, Unsigned(u64::from(u32::MAX) + 1), Some(Reason::BadField)),
        (5, Unsigned(1000), Some(Reason::BadField)),
        (6, Unsigned(3), Some(Reason::MissingField)),
        (7, Text(""), Some(Reason::BadField)),
        (8, Null, Some(Reason::BadField)),
        (9, Array(vec![Text("https://example.invalid/ref"), Bytes(&[0; 32]), Unsigned(3)]), None),
        (9, Array(vec![Text("ref"), Bytes(&[0; 31]), Unsigned(3)]), Some(Reason::BadField)),
        (11, Unsigned(16), Some(Reason::BadField)),
        (12, Array(vec![]), Some(Reason::MissingField)),
        (13, Bool(true), Some(Reason::BadField)),
        (15, Unsigned(16), Some(Reason::BadField)),
        (18, Unsigned(u64::from(u16::MAX) + 1), Some(Reason::BadField)),
    ];
    for (code, value, expected) in cases {
        let mut fields = item(1000, 2000);
        replace_field(&mut fields, code, value);
        let frame = signed(&signer, Kind::Item, key.key_id(), &cbor::encode(&map(fields)).unwrap(), DOMAIN);
        assert_eq!(verify_frame(&frame, &key, None).err().map(|error| error.reason), expected, "key {code}");
    }

    let mut fields = item(1000, 2000);
    fields.retain(|(code, _)| matches!(*code, 1..=5 | 13));
    for (target, expected) in [(0, None), (1, Some(Reason::BadField))] {
        let raw_map = cbor::encode(&map(fields.iter().cloned().chain([(20, Unsigned(target))]))).unwrap();
        let frame = signed(&signer, Kind::Pluck, key.key_id(), &raw_map, DOMAIN);
        assert_eq!(verify_frame(&frame, &key, None).err().map(|error| error.reason), expected);
    }
}

#[test]
fn beacon_stream_entries_check_length_width_and_trail_bounds() {
    use Value::{Array, Bool, Null, Unsigned};
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let sign_streams = |streams: Value<'static>| {
        let mut fields = beacon(1234);
        replace_field(&mut fields, 6, streams);
        sign_fields(&signer, Kind::Beacon, fields)
    };

    for (head, trail) in [
        (5, 3),
        (5, 6),
        (0, 1),
        (u64::MAX - 1, u64::MAX),
        (u64::MAX, 0),
        (u64::MAX, u64::MAX),
    ] {
        for lens in [None, Some(u64::from(u32::MAX))] {
            let mut entry = stream_entry(head, trail);
            if let Some(lens) = lens {
                entry.push(Unsigned(lens));
            }
            let streams = Array(vec![Array(entry)]);
            let frame = sign_streams(streams.clone());
            let got = verify_frame(&frame, &key, None)
                .unwrap_or_else(|error| panic!("head {head}, trail {trail}, lens {lens:?}: {error}"));
            assert_eq!(got.core_field(6), Some(&streams));
        }
    }

    let mut pre_a1 = stream_entry(5, 3);
    pre_a1.remove(2);
    let mut too_long = stream_entry(5, 3);
    too_long.extend([Unsigned(7), Unsigned(8)]);
    let mut bool_live = stream_entry(5, 3);
    bool_live[3] = Bool(true);
    let mut null_trail = stream_entry(5, 3);
    null_trail[2] = Null;
    let mut huge_b_stream = stream_entry(5, 3);
    huge_b_stream[8] = Unsigned(1 << 60);
    for (entry, detail) in [
        (Array(pre_a1), "stream-entry"),
        (Array(too_long), "stream-entry"),
        (Null, "stream-entry"),
        (Unsigned(7), "stream-entry"),
        (Array(bool_live), "stream-entry.live"),
        (Array(null_trail), "stream-entry.trail_seq"),
        (Array(huge_b_stream), "stream-entry.b_stream"),
        (Array(stream_entry(5, 7)), "stream-entry.trail_seq exceeds head_seq + 1"),
        (
            Array(stream_entry(0, u64::MAX)),
            "stream-entry.trail_seq exceeds head_seq + 1",
        ),
    ] {
        let frame = sign_streams(Array(vec![entry]));
        let error = verify_frame(&frame, &key, None).unwrap_err();
        assert_eq!((error.reason, error.detail), (Reason::BadField, detail));
    }

    for (index, detail) in [
        (0, "stream-entry.stream_id"),
        (3, "stream-entry.live"),
        (4, "stream-entry.loop_ms"),
        (5, "stream-entry.loop_max_ms"),
        (6, "stream-entry.default_ttl_s"),
        (7, "stream-entry.max_ttl_s"),
        (8, "stream-entry.b_stream"),
        (9, "stream-entry.lens"),
    ] {
        let mut entry = stream_entry(5, 3);
        entry.push(Unsigned(7));
        entry[index] = Unsigned(u64::from(u32::MAX) + 1);
        let frame = sign_streams(Array(vec![Array(entry)]));
        let error = verify_frame(&frame, &key, None).unwrap_err();
        assert_eq!((error.reason, error.detail), (Reason::BadField, detail));
    }
}

#[test]
fn beacon_rejects_malformed_page_digest_capsid_and_relay_fields() {
    use Value::{Array, Bool, Bytes, Null, Text, Unsigned};
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let unpaged = sign_fields(&signer, Kind::Beacon, beacon(1234));
    assert!(verify_frame(&unpaged, &key, None).is_ok());

    let mut paged = beacon(1234);
    paged.extend([
        (7, Array(vec![Unsigned(7), Unsigned(8)])),
        (9, Bytes(&[0; 8])),
        (10, map([])),
        (11, map([])),
    ]);
    let paged = sign_fields(&signer, Kind::Beacon, paged);
    let got = verify_frame(&paged, &key, None).unwrap();
    assert_eq!(got.core_field(7), Some(&Array(vec![Unsigned(7), Unsigned(8)])));
    assert_eq!(got.core_field(9), Some(&Bytes(&[0; 8])));

    for (code, value, detail) in [
        (4, Unsigned(u64::from(u32::MAX) + 1), "next_beacon_ms"),
        (6, Null, "streams"),
        (7, Null, "page"),
        (7, Array(vec![Unsigned(0)]), "page"),
        (7, Array(vec![Bool(false), Unsigned(1)]), "page"),
        (7, Array(vec![Unsigned(0), Unsigned(9)]), "page"),
        (7, Array(vec![Unsigned(8), Unsigned(8)]), "page index"),
        (7, Array(vec![Unsigned(0), Unsigned(0)]), "page index"),
        (8, Unsigned(u64::from(u32::MAX) + 1), "b_station"),
        (9, Null, "catalog_digest"),
        (9, Bytes(&[0; 7]), "catalog_digest"),
        (9, Bytes(&[0; 9]), "catalog_digest"),
        (9, Text("12345678"), "catalog_digest"),
        (10, Null, "capsid"),
        (10, Array(vec![]), "capsid"),
        (11, Null, "relay"),
        (11, Bool(false), "relay"),
    ] {
        let mut fields = beacon(1234);
        replace_field(&mut fields, code, value);
        let frame = sign_fields(&signer, Kind::Beacon, fields);
        let error = verify_frame(&frame, &key, None).unwrap_err();
        assert_eq!((error.reason, error.detail), (Reason::BadField, detail), "key {code}");
    }
}

#[test]
fn optional_time_check_clamps_ttl_and_obeys_inclusive_edges() {
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let raw_map = cbor::encode(&map(item(10_000, 1_000_000))).unwrap();
    let mut frame = signed(&signer, Kind::Item, key.key_id(), &raw_map, DOMAIN);
    for (time, expected) in [
        (None, None),
        (check(5000, 0), None),
        (check(4999, 0), Some(Reason::NotYetValid)),
        (check(309_999, 0), None),
        (check(310_000, 0), Some(Reason::Expired)),
        (check(310_050, 51), None),
        (check(310_050, 50), Some(Reason::Expired)),
        (check(4999, -1), None),
        (check(u64::MAX, i64::MIN), Some(Reason::Expired)),
        (check(0, i64::MAX), Some(Reason::NotYetValid)),
    ] {
        assert_eq!(verify_frame(&frame, &key, time).err().map(|error| error.reason), expected, "{time:?}");
    }
    *frame.last_mut().unwrap() ^= 1;
    assert_eq!(verify_frame(&frame, &key, check(310_000, 0)).unwrap_err().reason, Reason::Expired);
    assert_eq!(verify_frame(&frame, &key, None).unwrap_err().reason, Reason::BadSignature);

    let raw_map = cbor::encode(&map(item(u64::MAX - 1, u64::MAX))).unwrap();
    let edge = signed(&signer, Kind::Item, key.key_id(), &raw_map, DOMAIN);
    assert!(verify_frame(&edge, &key, check(u64::MAX - 1, 0)).is_ok());
    assert_eq!(verify_frame(&edge, &key, check(u64::MAX, 0)).unwrap_err().reason, Reason::Expired);
}

#[test]
fn item_time_check_uses_each_class_cap_and_the_unknown_class_fallback() {
    use Value::{Text, Unsigned};
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let issued = 10_000;
    let signed_expiry = issued + 100_000_000;
    for (class, cap_ms, keyed) in [
        (1, 300_000, false),
        (2, 3_600_000, false),
        (3, 900_000, true),
        (4, 3_600_000, false),
        (5, 86_400_000, false),
        (6, 3_600_000, true),
        (7, 3_600_000, true),
        (8, 3_600_000, true),
        (9, 3_600_000, true),
        (u64::from(u16::MAX), 86_400_000, false),
    ] {
        let mut fields = item(issued, signed_expiry);
        replace_field(&mut fields, 6, Unsigned(class));
        if keyed {
            fields.push((10, Text("synthetic-state")));
        }
        let frame = sign_fields(&signer, Kind::Item, fields);
        let cap = issued + cap_ms;
        let parsed = verify_frame(&frame, &key, check(cap - 1, 0))
            .unwrap_or_else(|error| panic!("class {class} before the cap: {error}"));
        assert!(matches!(
            parsed.metadata(),
            FrameMetadata::Item { class: parsed_class, window, .. }
                if u64::from(parsed_class) == class && window.expires_at_ms == signed_expiry
        ));
        assert_eq!(
            verify_frame(&frame, &key, check(cap, 0)).unwrap_err().reason,
            Reason::Expired,
            "class {class} at the cap"
        );
    }
}

#[test]
fn pluck_time_check_uses_the_largest_class_cap() {
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    let issued = 10_000;
    let signed_expiry = issued + 100_000_000;
    let mut fields = item(issued, signed_expiry);
    fields.retain(|(code, _)| matches!(*code, 1..=5 | 13));
    fields.push((20, Value::Unsigned(0)));
    let frame = sign_fields(&signer, Kind::Pluck, fields);
    let cap = issued + 86_400_000;
    let parsed = verify_frame(&frame, &key, check(cap - 1, 0)).unwrap();
    assert!(matches!(
        parsed.metadata(),
        FrameMetadata::Pluck { target_seq: 0, window, .. } if window.expires_at_ms == signed_expiry
    ));
    assert_eq!(
        verify_frame(&frame, &key, check(cap, 0)).unwrap_err().reason,
        Reason::Expired
    );
    assert!(verify_frame(&frame, &key, None).is_ok());
}

#[test]
fn beacon_wallclock_is_signed_metadata_not_a_time_gate() {
    let fixture = fixture();
    let signer = test_signer(&fixture);
    let key = VerifierKey::from_bytes(signer.verifying_key().as_bytes()).unwrap();
    for wallclock_ms in [0, u64::MAX] {
        let frame = sign_fields(&signer, Kind::Beacon, beacon(wallclock_ms));
        for time in [None, check(1_000_000, 0), check(0, i64::MAX), check(u64::MAX, i64::MIN)] {
            let parsed = verify_frame(&frame, &key, time).unwrap();
            assert_eq!(parsed.metadata(), FrameMetadata::Beacon { epoch: 1, bseq: 1, wallclock_ms });
        }
    }
}
