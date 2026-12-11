use canticle_score::{
    Delivery, Error, MAX_DELIVERY_IDS, MAX_DEPTH, MAX_INPUT_BYTES, MAX_LABEL_BYTES, MAX_MARK_BYTES,
    MAX_MARKS, MAX_OCCURRENCES, MAX_OUTPUT_BYTES, MAX_TEXT_BYTES, Mode, Placement, Position,
    Scope, Score, VERSION,
};
use serde_json::{Value, json};

fn parse(value: Value) -> Result<Score, Error> {
    Score::parse(&serde_json::to_vec(&value).unwrap())
}

fn mark(name: &str, scope: Value) -> Value {
    json!([name, scope, null, null, null, []])
}

fn with_marks(text: &str, marks: Vec<Value>) -> Result<Score, Error> {
    parse(json!([VERSION, [["motif", text, marks]]]))
}

#[test]
fn contrasting_specimens_render_to_the_authored_plain_and_marked_outputs() {
    let score = Score::parse(include_bytes!("../examples/leave-room.json")).unwrap();
    assert_eq!(score.occurrences()[2].marks[0].name, "⟜");
    for (mode, expected) in [
        (Mode::Plain, include_str!("../examples/leave-room.plain.txt")),
        (Mode::Marked, include_str!("../examples/leave-room.marked.txt")),
    ] {
        assert_eq!(score.render(mode).unwrap(), expected);
        assert_eq!(score.render(mode).unwrap(), expected);
    }
    assert_eq!(score.occurrences()[3].return_of.as_deref(), Some("joined"));
    assert_eq!(score.occurrences()[3].text.as_deref(), Some("leave room"));
}

#[test]
fn unicode_spans_and_unknown_marks_preserve_source_values_and_authored_order() {
    let score = parse(json!([VERSION, [
        ["motif", "é水🙂", [
            ["響", ["event"], null, null, null, [
                mark("⟜", json!(["bytes", 0, 5])), mark("後", json!(["bytes", 5, 9]))
            ]]
        ]]
    ]])).unwrap();
    let occurrence = &score.occurrences()[0];
    assert_eq!(occurrence.text.as_deref(), Some("é水🙂"));
    assert_eq!(occurrence.marks[0].children[0].scope, Scope::Bytes { start: 0, end: 5 });
    assert_eq!(occurrence.marks[0].children[1].scope, Scope::Bytes { start: 5, end: 9 });
    assert_eq!(occurrence.marks[0].name, "響");
    assert_eq!(
        score.render(Mode::Marked).unwrap(),
        "@motif\n  text \"é水🙂\"\n  mark \"響\" event\n    mark \"⟜\" bytes 0..5 \"é水\"\n    mark \"後\" bytes 5..9 \"🙂\"\n"
    );
}

#[test]
fn invalid_scopes_are_refused_instead_of_rounding_to_character_boundaries() {
    for scope in [
        json!(["bytes", 1, 2]),
        json!(["bytes", 2, 4]),
        json!(["bytes", -1, 2]),
        json!(["bytes", 5, 2]),
        json!(["bytes", 0, 10]),
        json!(["bytes", 0.5, 2]),
        json!(["characters", 0, 2]),
        json!(["event", 0]),
        Value::Null,
    ] {
        assert_eq!(
            parse(json!([VERSION, [["motif", "é水🙂", [mark("mark", scope)]]]])),
            Err(Error::Scope)
        );
    }
    assert_eq!(
        parse(json!([VERSION, [["rest", null, [mark("anchor", json!(["bytes", 0, 0]))]]]])),
        Err(Error::Scope)
    );
}

#[test]
fn rendering_is_a_read_and_a_return_is_an_authored_occurrence() {
    let once = parse(json!([VERSION, [["opening", "leave room", []]]])).unwrap();
    let plain = once.render(Mode::Plain).unwrap();
    assert_eq!(plain, "@opening\n  text \"leave room\"\n");
    assert_eq!(once.render(Mode::Plain).unwrap(), plain);
    assert_eq!(once.occurrences().len(), 1);

    let twice = parse(json!([VERSION, [
        ["opening", "leave room", []], ["again", "leave room", [], "opening"]
    ]])).unwrap();
    assert_eq!(
        twice.render(Mode::Plain).unwrap(),
        format!("{plain}@again\n  return @opening (earlier occurrence)\n  text \"leave room\"\n")
    );
    assert_eq!(twice.occurrences()[1].label, "again");
    assert_eq!(twice.occurrences()[1].return_of.as_deref(), Some("opening"));
    assert_eq!(
        parse(json!([VERSION, [["opening", "", []], ["opening", "", []]]])),
        Err(Error::DuplicateLabel)
    );
    assert_eq!(
        parse(json!([VERSION, [["again", "", [], "again"]]])),
        Err(Error::ReferenceOrder)
    );
    assert_eq!(
        parse(json!([VERSION, [["early", "", [], "late"], ["late", "", []]]])),
        Err(Error::ReferenceOrder)
    );
    assert_eq!(
        parse(json!([VERSION, [["early", "", [], "one", "two"]]])),
        Err(Error::OccurrenceShape)
    );
}

#[test]
fn a_missing_reference_is_neither_an_empty_score_nor_chosen_quiet() {
    let empty = parse(json!([VERSION, []])).unwrap();
    assert_eq!(empty.render(Mode::Plain).unwrap(), "");

    let score = parse(json!([VERSION, [
        ["empty-text", "", []],
        ["rest", null, [mark("space", json!(["event"]))]],
        ["return", "a surviving line", [], "missing"]
    ]])).unwrap();
    assert_eq!(score.occurrences()[0].text.as_deref(), Some(""));
    assert_eq!(score.occurrences()[1].text, None);
    assert_eq!(
        score.render(Mode::Plain).unwrap(),
        concat!(
            "@empty-text\n  text \"\"\n",
            "@rest\n  quiet (chosen)\n",
            "@return\n  return @missing (unavailable)\n  text \"a surviving line\"\n"
        )
    );
    assert!(score.render(Mode::Marked).unwrap().contains("quiet (chosen)\n  mark \"space\" event"));
}

#[test]
fn unsupported_versions_and_ambiguous_json_do_not_enter_the_model() {
    assert_eq!(parse(json!(["canticle-score/1", []])), Err(Error::UnsupportedVersion));
    assert_eq!(
        Score::parse(br#"["canticle-score/0", [{"text":"one","text":"two"}]]"#),
        Err(Error::ObjectNotAllowed)
    );
    assert_eq!(
        Score::parse(br#"["canticle-score/0", [["event", "text", [["mark", {"scope":"event"}]]]]]"#),
        Err(Error::ObjectNotAllowed)
    );
    assert_eq!(Score::parse(br#"["canticle-score/0", []"#), Err(Error::Json));
    assert_eq!(Score::parse(&[0xff]), Err(Error::Json));
    let body = r#"Brackets [[[[[[[ and braces { "quoted" } and backslash \"#;
    let score = parse(json!([VERSION, [["event", body, []]]])).unwrap();
    assert_eq!(score.occurrences()[0].text.as_deref(), Some(body));
}

#[test]
fn score_limits_have_usable_edges_and_refuse_excess() {
    let mut exact = serde_json::to_vec(&json!([VERSION, []])).unwrap();
    exact.resize(MAX_INPUT_BYTES, b' ');
    assert!(Score::parse(&exact).is_ok());
    exact.push(b' ');
    assert_eq!(Score::parse(&exact), Err(Error::InputLimit));

    let deep = format!("{}null{}", "[".repeat(MAX_DEPTH + 1), "]".repeat(MAX_DEPTH + 1));
    assert_eq!(Score::parse(deep.as_bytes()), Err(Error::DepthLimit));

    let rows: Vec<_> = (0..=MAX_OCCURRENCES)
        .map(|index| json!([format!("event-{index}"), "", []]))
        .collect();
    assert_eq!(parse(json!([VERSION, &rows[..MAX_OCCURRENCES]])).unwrap().occurrences().len(), MAX_OCCURRENCES);
    assert_eq!(parse(json!([VERSION, rows])), Err(Error::OccurrenceLimit));

    let marks = vec![mark("mark", json!(["event"])); MAX_MARKS + 1];
    assert_eq!(
        parse(json!([VERSION, [["event", "", &marks[..MAX_MARKS]]]])).unwrap().occurrences()[0].marks.len(),
        MAX_MARKS
    );
    assert_eq!(parse(json!([VERSION, [["event", "", marks]]])), Err(Error::MarkLimit));

    let body = "é".repeat(MAX_TEXT_BYTES / 2);
    let name = "é".repeat(MAX_MARK_BYTES / 2);
    let label = "a".repeat(MAX_LABEL_BYTES);
    assert!(parse(json!([VERSION, [[label, body, [mark(&name, json!(["event"]))]]]])).is_ok());
    assert_eq!(
        parse(json!([VERSION, [["event", format!("{body}x"), []]]])),
        Err(Error::TextLimit)
    );
    assert_eq!(
        parse(json!([VERSION, [["event", "", [mark(&format!("{name}x"), json!(["event"]))]]]])),
        Err(Error::MarkName)
    );
    assert_eq!(parse(json!([VERSION, [[format!("{label}x"), "", []]]])), Err(Error::Label));
}

#[test]
fn marked_excerpt_expansion_cannot_exceed_the_output_budget() {
    let text = "x".repeat(MAX_TEXT_BYTES);
    let marks = vec![mark("hold", json!(["bytes", 0, MAX_TEXT_BYTES])); MAX_MARKS];
    let score = parse(json!([VERSION, [["motif", text, marks]]])).unwrap();
    let plain = score.render(Mode::Plain).unwrap();
    assert!(plain.len() <= MAX_OUTPUT_BYTES);
    assert!(plain.contains(&text));
    assert_eq!(score.render(Mode::Marked), Err(Error::OutputLimit));
}

#[test]
fn display_escapes_terminal_and_line_controls_without_mutating_the_score() {
    let body = "escape\u{1b}[31m\n@forged\u{9b}2J\u{202e}tail\\literal";
    let name = "\u{7}\"mark";
    let score = parse(json!([VERSION, [["actual", body, [mark(name, json!(["event"]))]]]])).unwrap();
    assert_eq!(score.occurrences()[0].text.as_deref(), Some(body));
    assert_eq!(score.occurrences()[0].marks[0].name, name);
    for mode in [Mode::Plain, Mode::Marked] {
        let rendered = score.render(mode).unwrap();
        assert!(rendered.contains(r"\u{1b}[31m\u{a}@forged\u{9b}2J\u{202e}tail\\literal"));
        assert_eq!(rendered.lines().count(), if mode == Mode::Plain { 2 } else { 3 });
        assert!(rendered.chars().all(|character| character == '\n' || !character.is_control()));
        assert!(!rendered.contains('\u{202e}'));
        if mode == Mode::Marked {
            assert!(rendered.contains(r#"\u{7}\"mark"#));
        }
    }
}

#[test]
fn same_text_and_mark_multiset_keep_distinct_governed_trees() {
    let anchor = json!(["⟜", ["bytes", 3, 3], 1, null, null, []]);
    let branch = |children: Vec<Value>| json!(["⟜", ["bytes", 0, 3], 2, null, null, children]);
    let release = json!(["release", ["bytes", 3, 5], 2, "divide", null, []]);
    let as_score = |children: Vec<Value>| {
        with_marks("ka ta", vec![json!(["phrase", ["event"], 3, "divide", null, children])]).unwrap()
    };
    let nested = as_score(vec![branch(vec![anchor.clone()]), release.clone()]);
    let sibling = as_score(vec![branch(vec![]), anchor, release]);
    assert_ne!(nested, sibling);
    assert_eq!(nested.render(Mode::Plain), sibling.render(Mode::Plain));
    assert_eq!(nested.occurrences()[0].marks[0].children[0].children[0].name, "⟜");
    assert_eq!(sibling.occurrences()[0].marks[0].children[1].name, "⟜");
    let nested_display = nested.render(Mode::Marked).unwrap();
    let sibling_display = sibling.render(Mode::Marked).unwrap();
    assert!(nested_display.contains("\n      mark \"⟜\" bytes 3..3 \"\" rank 1\n"));
    assert!(sibling_display.contains("\n    mark \"⟜\" bytes 3..3 \"\" rank 1\n"));
    assert_eq!(nested_display.matches("mark \"⟜\"").count(), 2);
    assert_eq!(sibling_display.matches("mark \"⟜\"").count(), 2);
}

#[test]
fn tree_checks_containment_rank_depth_order_and_binding() {
    let span = |name, start, end| mark(name, json!(["bytes", start, end]));
    let parent = |children: Vec<Value>| json!(["parent", ["bytes", 0, 3], 2, null, null, children]);
    let bridge = |children: Vec<Value>| json!(["bridge", ["bytes", 0, 3], null, null, null, children]);
    let bind = json!(["join", ["bytes", 0, 2], 2, "bind-next", null, []]);
    for (marks, error) in [
        (vec![span("first", 0, 3), span("cross", 2, 5)], Error::SiblingOrder),
        (vec![span("later", 3, 5), span("earlier", 0, 2)], Error::SiblingOrder),
        (vec![parent(vec![span("outside", 2, 5)])], Error::Containment),
        (vec![parent(vec![mark("outside", json!(["event"]))])], Error::Containment),
        (
            vec![parent(vec![bridge(vec![json!(["same-rank", ["bytes", 0, 2], 2, null, null, []])])])],
            Error::Rank,
        ),
        (vec![json!(["oversize-rank", ["event"], 9, null, null, []])], Error::Rank),
        (vec![json!(["unknown-role", ["event"], null, "mood", null, []])], Error::Role),
        (vec![bind.clone()], Error::Binding),
        (vec![bind.clone(), span("gap", 3, 5)], Error::Binding),
        (vec![bind.clone(), span("empty-target", 2, 2)], Error::Binding),
    ] {
        assert_eq!(with_marks("ka ta", marks), Err(error));
    }
    assert!(with_marks("ka ta", vec![bind, span("adjacent", 2, 5)])
        .unwrap().render(Mode::Marked).unwrap().contains("rank 2 bind-next\n"));

    let leaf = mark("too-deep", json!(["bytes", 0, 2]));
    let too_deep = parent(vec![bridge(vec![bridge(vec![leaf])])]);
    assert_eq!(with_marks("ka ta", vec![too_deep]), Err(Error::DepthLimit));
    let wide = bridge(vec![span("same", 0, 2); MAX_MARKS]);
    assert_eq!(with_marks("ka ta", vec![wide]), Err(Error::MarkLimit));
}

#[test]
fn same_tree_and_text_distinguish_within_word_anchors_without_normalizing() {
    let word = "e\u{301}cho";
    let as_score = |anchor| {
        with_marks(word, vec![json!(["⟜", ["bytes", 0, 6], 1, null, ["within", anchor, null], []])])
            .unwrap()
    };
    let first = as_score(1);
    let second = as_score(3);
    assert_ne!(first, second);
    assert_eq!(first.occurrences()[0].text.as_deref().unwrap().as_bytes(), word.as_bytes());
    assert_eq!(first.render(Mode::Plain), second.render(Mode::Plain));
    for (score, anchor) in [(first, 1), (second, 3)] {
        assert_eq!(
            score.occurrences()[0].marks[0].position,
            Some(Position { placement: Placement::Within, anchor, stress_anchor: None })
        );
        assert!(score.render(Mode::Marked).unwrap().contains(&format!("anchor @{anchor} stress unknown")));
    }
}

#[test]
fn edge_written_and_doubled_marks_do_not_invent_stress() {
    let prepositive = json!(["⟜", ["bytes", 0, 6], null, null, ["prepositive", 0, null], []]);
    let postpositive = json!(["⟜", ["bytes", 0, 6], null, null, ["postpositive", 6, null], []]);
    let explicit = json!(["⟜", ["bytes", 0, 6], null, null, ["stress-anchored", 3, 3], []]);
    let independent = json!(["⟜", ["bytes", 0, 6], null, null, ["postpositive", 6, 3], []]);
    let score = with_marks(
        "e\u{301}cho",
        vec![prepositive.clone(), prepositive, postpositive, explicit, independent],
    ).unwrap();
    let marks = &score.occurrences()[0].marks;
    assert_eq!(marks[0], marks[1]);
    assert_eq!(marks[2].position.unwrap().placement, Placement::Postpositive);
    assert_eq!(marks[2].position.unwrap().stress_anchor, None);
    assert_eq!(marks[4].position.unwrap().stress_anchor, Some(3));
    let rendered = score.render(Mode::Marked).unwrap();
    let placements: Vec<_> = rendered.lines().skip(2)
        .map(|line| line.split_once(" placement ").unwrap().1)
        .collect();
    assert_eq!(placements, [
        "prepositive anchor @0 stress unknown",
        "prepositive anchor @0 stress unknown",
        "postpositive anchor @6 stress unknown",
        "stress-anchored anchor @3 stress @3",
        "postpositive anchor @6 stress @3",
    ]);
}

#[test]
fn placement_refuses_bad_offsets_and_unsupported_kinds() {
    for position in [
        json!(["within", 4, null]),
        json!(["within", 2, null]),
        json!(["postpositive", 3, 2]),
        json!(["prepositive", 0, 6]),
        json!(["stress-anchored", 1, null]),
        json!(["stress-anchored", 1, 3]),
        json!(["unrecognized", 1, null]),
    ] {
        let mark = json!(["⟜", ["bytes", 0, 3], null, null, position, []]);
        assert_eq!(with_marks("e\u{301}cho", vec![mark]), Err(Error::Position));
    }
    let mark = json!(["⟜", ["bytes", 0, 3], null, null, ["unspecified", 3, null], []]);
    assert!(with_marks("e\u{301}cho", vec![mark]).unwrap().render(Mode::Marked).unwrap()
        .contains("placement unspecified anchor @3 stress unknown"));
}

#[test]
fn delivery_projection_keeps_authored_returns_order_and_unknown_gaps() {
    let score = Score::parse(include_bytes!("../examples/delivery-score.json")).unwrap();
    let authored = score.occurrences();
    assert_eq!(authored[0].text, authored[1].text);
    assert_ne!(authored[0].label, authored[1].label);
    assert_ne!(authored[0].marks, authored[1].marks);
    assert_eq!(authored[1].return_of.as_deref(), Some("A1"));

    let observed = ["A4", "A1", "A2", "A2", "rest"];
    let view = score.delivery_view(&observed).unwrap();
    assert_eq!(view.entries().collect::<Vec<_>>(), [
        Delivery::Text(&authored[0]),
        Delivery::Text(&authored[1]),
        Delivery::Unavailable { label: "A3" },
        Delivery::Text(&authored[3]),
        Delivery::Quiet(&authored[4]),
    ]);
    for mode in [Mode::Plain, Mode::Marked] {
        let rendered = view.render(mode).unwrap();
        assert_eq!(rendered.matches("\n@A2\n").count(), 1);
        assert!(rendered.contains("@A2\n  return @A1 (earlier occurrence)\n  text \"leave room\""));
        assert!(rendered.contains("\n@A3\n  unavailable (unknown)\n@A4\n  text \"an answer\""));
        assert!(rendered.contains("\n@rest\n  quiet (chosen)\n"));
        assert!(!rendered.contains("this phrase was not observed"));
        assert!(!rendered.contains("unseen-mark"));
        assert_eq!(rendered.contains("mark \"refrain\""), mode == Mode::Marked);
    }
    let subset = score.delivery_view(&["A2"]).unwrap().render(Mode::Marked).unwrap();
    assert!(subset.contains("@A1\n  unavailable (unknown)\n@A2\n  return @A1 (unavailable)\n"));
    assert!(!subset.contains("mark \"first\""));
    assert!(subset.contains("@rest\n  unavailable (unknown)\n"));
    assert_eq!(score.occurrences().len(), 5);
    assert!(score.render(Mode::Plain).unwrap().contains("this phrase was not observed"));
}

#[test]
fn delivery_ids_are_bounded_and_never_infer_order_or_gaps_from_labels() {
    let score = parse(json!([VERSION, [["A4", "", []], ["A2", "text", []]]])).unwrap();
    let authored = score.occurrences();
    let view = score.delivery_view(&["A2", "A4"]).unwrap();
    assert_eq!(
        view.entries().collect::<Vec<_>>(),
        [Delivery::Text(&authored[0]), Delivery::Text(&authored[1])]
    );
    assert_eq!(view.render(Mode::Plain).unwrap(), "@A4\n  text \"\"\n@A2\n  text \"text\"\n");
    assert_eq!(score.delivery_view(&["A3"]).unwrap_err(), Error::UnknownDeliveryId);
    assert!(score.delivery_view(&["A2"; MAX_DELIVERY_IDS]).is_ok());
    assert_eq!(
        score.delivery_view(&["A2"; MAX_DELIVERY_IDS + 1]).unwrap_err(),
        Error::DeliveryLimit
    );
}
