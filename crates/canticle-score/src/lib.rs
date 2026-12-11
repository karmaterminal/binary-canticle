#![forbid(unsafe_code)]

use std::fmt::{self, Write};

use serde_json::Value;

pub const VERSION: &str = "canticle-score/0";
pub const MAX_INPUT_BYTES: usize = 16_384;
pub const MAX_OUTPUT_BYTES: usize = 16_384;
pub const MAX_DEPTH: usize = 10;
pub const MAX_MARK_DEPTH: usize = 3;
pub const MAX_OCCURRENCES: usize = 16;
pub const MAX_MARKS: usize = 16;
pub const MAX_TEXT_BYTES: usize = 1024;
pub const MAX_MARK_BYTES: usize = 64;
pub const MAX_LABEL_BYTES: usize = 32;
pub const MAX_RANK: u8 = 8;
pub const MAX_DELIVERY_IDS: usize = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    InputLimit,
    DepthLimit,
    ObjectNotAllowed,
    Json,
    UnsupportedVersion,
    ScoreShape,
    OccurrenceLimit,
    OccurrenceShape,
    Label,
    DuplicateLabel,
    ReferenceOrder,
    TextLimit,
    MarkLimit,
    MarkShape,
    MarkName,
    Scope,
    Containment,
    SiblingOrder,
    Rank,
    Role,
    Binding,
    Position,
    DeliveryLimit,
    UnknownDeliveryId,
    OutputLimit,
}

impl Error {
    pub const fn code(self) -> &'static str {
        match self {
            Self::InputLimit => "score-input-limit",
            Self::DepthLimit => "score-depth-limit",
            Self::ObjectNotAllowed => "score-object-not-allowed",
            Self::Json => "score-invalid-json",
            Self::UnsupportedVersion => "score-unsupported-version",
            Self::ScoreShape => "score-shape",
            Self::OccurrenceLimit => "score-occurrence-limit",
            Self::OccurrenceShape => "score-occurrence-shape",
            Self::Label => "score-label",
            Self::DuplicateLabel => "score-duplicate-label",
            Self::ReferenceOrder => "score-reference-order",
            Self::TextLimit => "score-text-limit",
            Self::MarkLimit => "score-mark-limit",
            Self::MarkShape => "score-mark-shape",
            Self::MarkName => "score-mark-name",
            Self::Scope => "score-scope",
            Self::Containment => "score-containment",
            Self::SiblingOrder => "score-sibling-order",
            Self::Rank => "score-rank",
            Self::Role => "score-role",
            Self::Binding => "score-binding",
            Self::Position => "score-position",
            Self::DeliveryLimit => "score-delivery-limit",
            Self::UnknownDeliveryId => "score-unknown-delivery-id",
            Self::OutputLimit => "score-output-limit",
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output.write_str(self.code())
    }
}

impl std::error::Error for Error {}

impl From<fmt::Error> for Error {
    fn from(_: fmt::Error) -> Self {
        Self::OutputLimit
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Mode {
    Plain,
    Marked,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Scope {
    Event,
    Bytes { start: usize, end: usize },
}

impl Scope {
    fn bounds(self, text: Option<&str>) -> (usize, usize) {
        match self {
            Self::Event => (0, text.map_or(0, str::len)),
            Self::Bytes { start, end } => (start, end),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Role {
    Divide,
    BindNext,
}

impl Role {
    const fn name(self) -> &'static str {
        match self {
            Self::Divide => "divide",
            Self::BindNext => "bind-next",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Placement {
    Unspecified,
    Within,
    Prepositive,
    Postpositive,
    StressAnchored,
}

impl Placement {
    const fn name(self) -> &'static str {
        match self {
            Self::Unspecified => "unspecified",
            Self::Within => "within",
            Self::Prepositive => "prepositive",
            Self::Postpositive => "postpositive",
            Self::StressAnchored => "stress-anchored",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Position {
    pub placement: Placement,
    pub anchor: usize,
    pub stress_anchor: Option<usize>,
}

#[derive(Debug, Eq, PartialEq)]
pub struct Mark {
    pub name: String,
    pub scope: Scope,
    pub rank: Option<u8>,
    pub role: Option<Role>,
    pub position: Option<Position>,
    pub children: Vec<Mark>,
}

#[derive(Debug, Eq, PartialEq)]
pub struct Occurrence {
    pub label: String,
    pub text: Option<String>,
    pub marks: Vec<Mark>,
    pub return_of: Option<String>,
}

#[derive(Debug, Eq, PartialEq)]
pub struct Score {
    occurrences: Vec<Occurrence>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Delivery<'a> {
    Text(&'a Occurrence),
    Quiet(&'a Occurrence),
    Unavailable { label: &'a str },
}

#[derive(Debug)]
pub struct DeliveryView<'a> {
    score: &'a Score,
    seen: [bool; MAX_OCCURRENCES],
}

impl DeliveryView<'_> {
    pub fn entries(&self) -> impl Iterator<Item = Delivery<'_>> + '_ {
        self.score.occurrences.iter().enumerate().map(|(index, event)| {
            if !self.seen[index] {
                Delivery::Unavailable { label: &event.label }
            } else if event.text.is_some() {
                Delivery::Text(event)
            } else {
                Delivery::Quiet(event)
            }
        })
    }

    pub fn render(&self, mode: Mode) -> Result<String, Error> {
        self.score.render_selected(mode, |index| self.seen[index])
    }
}

impl Score {
    pub fn parse(input: &[u8]) -> Result<Self, Error> {
        check_json_limits(input)?;
        let json: Value = serde_json::from_slice(input).map_err(|_| Error::Json)?;
        let Value::Array(document) = json else {
            return Err(Error::ScoreShape);
        };
        let [Value::String(version), Value::Array(rows)] = document.as_slice() else {
            return Err(Error::ScoreShape);
        };
        if version != VERSION {
            return Err(Error::UnsupportedVersion);
        }
        if rows.len() > MAX_OCCURRENCES {
            return Err(Error::OccurrenceLimit);
        }
        let occurrences = rows.iter().map(parse_occurrence).collect::<Result<Vec<_>, _>>()?;
        for (index, event) in occurrences.iter().enumerate() {
            if occurrences[..index].iter().any(|earlier| earlier.label == event.label) {
                return Err(Error::DuplicateLabel);
            }
            if event.return_of.as_deref().is_some_and(|label| {
                occurrences[index..].iter().any(|later| later.label == label)
            }) {
                return Err(Error::ReferenceOrder);
            }
        }
        Ok(Self { occurrences })
    }

    pub fn occurrences(&self) -> &[Occurrence] {
        &self.occurrences
    }

    pub fn render(&self, mode: Mode) -> Result<String, Error> {
        self.render_selected(mode, |_| true)
    }

    pub fn delivery_view(&self, observed_ids: &[&str]) -> Result<DeliveryView<'_>, Error> {
        if observed_ids.len() > MAX_DELIVERY_IDS {
            return Err(Error::DeliveryLimit);
        }
        let mut seen = [false; MAX_OCCURRENCES];
        for &label in observed_ids {
            let index = self.occurrences.iter().position(|event| event.label == label)
                .ok_or(Error::UnknownDeliveryId)?;
            seen[index] = true;
        }
        Ok(DeliveryView { score: self, seen })
    }

    fn render_selected(&self, mode: Mode, is_available: impl Fn(usize) -> bool) -> Result<String, Error> {
        let mut output = BoundedOutput(String::new());
        for (index, event) in self.occurrences.iter().enumerate() {
            writeln!(output, "@{}", event.label)?;
            if !is_available(index) {
                output.write_str("  unavailable (unknown)\n")?;
                continue;
            }
            if let Some(label) = event.return_of.as_deref() {
                let available = self.occurrences[..index].iter()
                    .position(|earlier| earlier.label == label)
                    .is_some_and(&is_available);
                let status = if available { "earlier occurrence" } else { "unavailable" };
                writeln!(output, "  return @{label} ({status})")?;
            }
            if let Some(text) = event.text.as_deref() {
                output.write_str("  text ")?;
                output.quoted(text)?;
                output.write_char('\n')?;
            } else {
                output.write_str("  quiet (chosen)\n")?;
            }
            if mode == Mode::Marked {
                render_marks(&mut output, &event.marks, event.text.as_deref(), 1)?;
            }
        }
        Ok(output.0)
    }
}

fn check_json_limits(input: &[u8]) -> Result<(), Error> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(Error::InputLimit);
    }
    let mut depth = 0usize;
    let mut in_string = false;
    let mut escaped = false;
    for &byte in input {
        if in_string {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                in_string = false;
            }
            continue;
        }
        match byte {
            b'"' => in_string = true,
            b'{' | b'}' => return Err(Error::ObjectNotAllowed),
            b'[' => {
                depth += 1;
                if depth > MAX_DEPTH {
                    return Err(Error::DepthLimit);
                }
            }
            b']' => depth = depth.checked_sub(1).ok_or(Error::Json)?,
            _ => {}
        }
    }
    Ok(())
}

fn parse_label(value: &Value) -> Result<String, Error> {
    let label = value.as_str().ok_or(Error::Label)?;
    if label.is_empty()
        || label.len() > MAX_LABEL_BYTES
        || !label.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err(Error::Label);
    }
    Ok(label.to_owned())
}

fn parse_occurrence(value: &Value) -> Result<Occurrence, Error> {
    let fields = value.as_array().ok_or(Error::OccurrenceShape)?;
    let (label, text, marks, reference) = match fields.as_slice() {
        [label, text, marks] => (label, text, marks, None),
        [label, text, marks, reference] => (label, text, marks, Some(reference)),
        _ => return Err(Error::OccurrenceShape),
    };
    let label = parse_label(label)?;
    let text = match text {
        Value::String(text) if text.len() <= MAX_TEXT_BYTES => Some(text.to_owned()),
        Value::String(_) => return Err(Error::TextLimit),
        Value::Null => None,
        _ => return Err(Error::OccurrenceShape),
    };
    let marks = MarkParser { text: text.as_deref(), remaining: MAX_MARKS }
        .level(marks, Scope::Event, None, 1)?;
    Ok(Occurrence {
        label,
        text,
        marks,
        return_of: reference.map(parse_label).transpose()?,
    })
}

struct MarkParser<'a> {
    text: Option<&'a str>,
    remaining: usize,
}

impl MarkParser<'_> {
    fn level(
        &mut self,
        value: &Value,
        parent: Scope,
        ancestor_rank: Option<u8>,
        depth: usize,
    ) -> Result<Vec<Mark>, Error> {
        let entries = value.as_array().ok_or(Error::MarkShape)?;
        if entries.is_empty() {
            return Ok(Vec::new());
        }
        if depth > MAX_MARK_DEPTH {
            return Err(Error::DepthLimit);
        }
        let (parent_start, parent_end) = parent.bounds(self.text);
        let mut marks = Vec::new();
        for value in entries {
            self.remaining = self.remaining.checked_sub(1).ok_or(Error::MarkLimit)?;
            let fields = value.as_array().ok_or(Error::MarkShape)?;
            let [name, scope, rank, role, position, children] = fields.as_slice() else {
                return Err(Error::MarkShape);
            };
            let name = name.as_str()
                .filter(|name| !name.is_empty() && name.len() <= MAX_MARK_BYTES)
                .ok_or(Error::MarkName)?;
            let scope = parse_scope(scope, self.text)?;
            let (start, end) = scope.bounds(self.text);
            if start < parent_start || end > parent_end || (scope == Scope::Event && parent != Scope::Event) {
                return Err(Error::Containment);
            }
            let rank = parse_rank(rank, ancestor_rank)?;
            let role = parse_role(role)?;
            let position = parse_position(position, self.text, (start, end))?;
            let children = self.level(children, scope, rank.or(ancestor_rank), depth + 1)?;
            marks.push(Mark { name: name.to_owned(), scope, rank, role, position, children });
        }
        for pair in marks.windows(2) {
            let left = pair[0].scope.bounds(self.text);
            let right = pair[1].scope.bounds(self.text);
            if left != right && left.1 > right.0 {
                return Err(Error::SiblingOrder);
            }
            if pair[0].role == Some(Role::BindNext)
                && (!matches!(pair[0].scope, Scope::Bytes { .. })
                    || !matches!(pair[1].scope, Scope::Bytes { .. })
                    || left.0 == left.1 || right.0 == right.1 || left.1 != right.0)
            {
                return Err(Error::Binding);
            }
        }
        if marks.last().is_some_and(|mark| mark.role == Some(Role::BindNext)) {
            return Err(Error::Binding);
        }
        Ok(marks)
    }
}

fn parse_scope(scope: &Value, text: Option<&str>) -> Result<Scope, Error> {
    let scope = scope.as_array().ok_or(Error::Scope)?;
    match scope.as_slice() {
        [kind] if kind.as_str() == Some("event") => Ok(Scope::Event),
        [kind, start, end] if kind.as_str() == Some("bytes") => {
            let text = text.ok_or(Error::Scope)?;
            let start = offset(start)?;
            let end = offset(end)?;
            if start > end || !text.is_char_boundary(start) || !text.is_char_boundary(end) {
                return Err(Error::Scope);
            }
            Ok(Scope::Bytes { start, end })
        }
        _ => Err(Error::Scope),
    }
}

fn parse_rank(rank: &Value, ancestor: Option<u8>) -> Result<Option<u8>, Error> {
    if rank.is_null() {
        return Ok(None);
    }
    let rank = rank.as_u64().and_then(|rank| u8::try_from(rank).ok())
        .filter(|rank| (1..=MAX_RANK).contains(rank))
        .ok_or(Error::Rank)?;
    if ancestor.is_some_and(|ceiling| rank >= ceiling) {
        return Err(Error::Rank);
    }
    Ok(Some(rank))
}

fn parse_role(role: &Value) -> Result<Option<Role>, Error> {
    match role {
        Value::Null => Ok(None),
        Value::String(role) if role == "divide" => Ok(Some(Role::Divide)),
        Value::String(role) if role == "bind-next" => Ok(Some(Role::BindNext)),
        _ => Err(Error::Role),
    }
}

fn parse_position(
    value: &Value,
    text: Option<&str>,
    (start, end): (usize, usize),
) -> Result<Option<Position>, Error> {
    if value.is_null() {
        return Ok(None);
    }
    let text = text.ok_or(Error::Position)?;
    let fields = value.as_array().ok_or(Error::Position)?;
    let [kind, anchor, stress] = fields.as_slice() else {
        return Err(Error::Position);
    };
    let placement = match kind.as_str() {
        Some("unspecified") => Placement::Unspecified,
        Some("within") => Placement::Within,
        Some("prepositive") => Placement::Prepositive,
        Some("postpositive") => Placement::Postpositive,
        Some("stress-anchored") => Placement::StressAnchored,
        _ => return Err(Error::Position),
    };
    let parse_offset = |value: &Value| {
        let anchor = offset(value).map_err(|_| Error::Position)?;
        if !(start..=end).contains(&anchor) || !text.is_char_boundary(anchor) {
            return Err(Error::Position);
        }
        Ok(anchor)
    };
    let anchor = parse_offset(anchor)?;
    let stress_anchor = if stress.is_null() { None } else { Some(parse_offset(stress)?) };
    if placement == Placement::StressAnchored && stress_anchor != Some(anchor) {
        return Err(Error::Position);
    }
    Ok(Some(Position { placement, anchor, stress_anchor }))
}

fn offset(value: &Value) -> Result<usize, Error> {
    value.as_u64().and_then(|value| usize::try_from(value).ok()).ok_or(Error::Scope)
}

fn render_marks(
    output: &mut BoundedOutput,
    marks: &[Mark],
    text: Option<&str>,
    indent: usize,
) -> Result<(), Error> {
    for mark in marks {
        for _ in 0..indent {
            output.write_str("  ")?;
        }
        output.write_str("mark ")?;
        output.quoted(&mark.name)?;
        match mark.scope {
            Scope::Event => output.write_str(" event")?,
            Scope::Bytes { start, end } => {
                let excerpt = text.and_then(|text| text.get(start..end)).ok_or(Error::Scope)?;
                write!(output, " bytes {start}..{end} ")?;
                output.quoted(excerpt)?;
            }
        }
        if let Some(rank) = mark.rank {
            write!(output, " rank {rank}")?;
        }
        if let Some(role) = mark.role {
            write!(output, " {}", role.name())?;
        }
        if let Some(position) = mark.position {
            write!(output, " placement {} anchor @{}", position.placement.name(), position.anchor)?;
            match position.stress_anchor {
                Some(stress) => write!(output, " stress @{stress}")?,
                None => output.write_str(" stress unknown")?,
            }
        }
        output.write_char('\n')?;
        render_marks(output, &mark.children, text, indent + 1)?;
    }
    Ok(())
}

struct BoundedOutput(String);

impl Write for BoundedOutput {
    fn write_str(&mut self, text: &str) -> fmt::Result {
        if text.len() > MAX_OUTPUT_BYTES - self.0.len() {
            return Err(fmt::Error);
        }
        self.0.push_str(text);
        Ok(())
    }
}

impl BoundedOutput {
    fn quoted(&mut self, text: &str) -> fmt::Result {
        self.write_char('"')?;
        for character in text.chars() {
            match character {
                '"' => self.write_str("\\\"")?,
                '\\' => self.write_str("\\\\")?,
                _ if character.is_control()
                    || matches!(character, '\u{061c}' | '\u{200e}'..='\u{200f}'
                        | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}') =>
                {
                    write!(self, "\\u{{{:x}}}", u32::from(character))?;
                }
                _ => self.write_char(character)?,
            }
        }
        self.write_char('"')
    }
}
