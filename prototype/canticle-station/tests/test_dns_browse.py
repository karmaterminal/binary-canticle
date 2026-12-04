import base64
import contextlib
import io
import json
import subprocess
import sys
import tempfile
import textwrap
import types
import unittest
from pathlib import Path
from unittest import mock

from canticle import dns_browse
from canticle.__main__ import main
from canticle.dns_browse import Answer, Browser
from canticle.manifest import Manifest, StationEntry

PUB = bytes.fromhex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a')
PUB2 = bytes.fromhex('3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c')  # RFC 8032 TEST 2
SERVICE = '_canticle._udp.example.org.'
INSTANCE = 'cael.' + SERVICE
RUNE = 'rune.' + SERVICE
# Out of zone, with a suffix as long as example.org's: slicing the service off it would leave "cael".
ELSEWHERE = 'cael._canticle._udp.evilnet.org.'


def k_hint(pub):
    return 'ed25519:' + base64.b64encode(pub).decode()


def non_canonical(hint):
    """The same key, its last base64 character changed only in the bits the decoder drops."""
    alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    key = base64.b64decode(hint[8:])
    return next(hint[:-2] + c + hint[-1] for c in alphabet
                if c != hint[-2] and base64.b64decode(hint[8:-2] + c + hint[-1]) == key)


class FakeResolver:
    def __init__(self, answers):
        self.answers = answers
        self.calls = []

    def resolve(self, name, kind):
        self.calls.append((name, kind))
        return self.answers.get((name, kind), Answer((), 60))


class BrowseTests(unittest.TestCase):
    def setUp(self):
        self.grant = StationEntry('cael', PUB, frozenset(), streams=('hymn', 'private'),
                                  public_streams=('hymn',))
        self.manifest = Manifest([self.grant])
        self.now = 0
        self.answers = {
            (SERVICE, 'PTR'): Answer((INSTANCE, 'stranger.' + SERVICE, 'out._canticle._udp.other.org.'), 300),
            (INSTANCE, 'SRV'): Answer(((0, 0, 47113, 'relay.example.org.'),), 120),
            (INSTANCE, 'TXT'): Answer((('txtvers=1', f'sid={self.grant.key_id.hex()}',
                                       'k=ed25519:' + base64.b64encode(PUB).decode(),
                                       'streams=hymn,private'),), 120),
        }

    def test_public_catalog_only_and_mismatch(self):
        resolver = FakeResolver(self.answers)
        result = Browser(resolver, self.manifest, 'example.org', lambda: self.now).browse()
        self.assertEqual(result['stations'][0]['public_streams'], ['hymn'])
        # A `streams` disagreement is an alert on a registered station: the manifest names the catalog.
        self.assertEqual(result['stations'][0]['mismatches'], ['streams'])
        self.assertEqual(result['stations'][0]['locators'][0]['port'], 47113)
        self.assertEqual((len(result['stations']), result['enrolled']), (1, []))
        self.assertEqual(len(resolver.calls), 3)
        self.assertNotIn('private', str(result))

    def test_missing_catalog_fails_closed(self):
        m = Manifest([StationEntry('cael', PUB, frozenset(), streams=('hymn',))])
        resolver = FakeResolver(self.answers)
        self.assertEqual(Browser(resolver, m, 'example.org').browse()['stations'], [])
        self.assertEqual(resolver.calls, [(SERVICE, 'PTR')])

    def test_key_mismatch_alert_does_not_change_grant(self):
        self.answers[(INSTANCE, 'TXT')] = Answer((('sid=0000000000000000', 'k=ed25519:bogus', 'streams=private'),), 120)
        result = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()
        # The alert is still raised; a TXT naming another key is not this station's registration (#217).
        self.assertEqual(result['stations'], [])
        row = result['enrolled'][0]
        self.assertEqual(row['mismatches'], ['k', 'sid', 'streams'])
        self.assertEqual(row['reasons'], ['k', 'sid', 'txtvers'])
        self.assertEqual(row['public_streams'], ['hymn'])
        self.assertNotIn('locators', row)

    def test_duplicate_txt_keys_are_invalid_and_have_no_value(self):
        expected_sid = self.grant.key_id.hex()
        expected_key = 'ed25519:' + base64.b64encode(PUB).decode()
        # Within one TXT RR, a repeated key has no usable value, even if it appears again later.
        self.answers[(INSTANCE, 'TXT')] = Answer((('txtvers=1', 'sid=0000000000000000', 'k=ed25519:bogus',
                                                   'streams=hymn', f'SiD={expected_sid}', f'K={expected_key}'),),
                                                 120)
        row = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()['enrolled'][0]
        self.assertEqual((row['mismatches'], row['reasons']), (['txt-invalid'], ['txt-invalid']))
        self.assertEqual(row['key_id'], expected_sid)
        self.assertEqual(row['public_streams'], ['hymn'])
        # Across RRs keys are never merged (#217): each RR is its own record, judged alone, so the second
        # RR's SID repeats nothing. Two RRs are ambiguous; each RR's disagreements are still reported.
        self.answers[(INSTANCE, 'TXT')] = Answer((('sid=0000000000000000', 'k=ed25519:bogus', 'streams=hymn'),
                                                  (f'K={expected_key}', f'SID={expected_sid}')), 120)
        row = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()['enrolled'][0]
        self.assertEqual((row['mismatches'], row['reasons']), (['k', 'sid'], ['txt-ambiguous']))

    def test_lone_mixed_case_txt_keys_are_checked_for_mismatch(self):
        self.answers[(INSTANCE, 'TXT')] = Answer((('SiD=0000000000000000',
                                                   'K=ed25519:bogus', 'StReAmS=private'),), 120)
        row = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()['enrolled'][0]
        self.assertEqual(row['mismatches'], ['k', 'sid', 'streams'])
        self.assertEqual(row['reasons'], ['k', 'sid', 'txtvers'])

    def test_oversized_txt_is_ignored_and_reported(self):
        self.answers[(INSTANCE, 'TXT')] = Answer(((('streams=' + 'x' * 5000),),), 120)
        row = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()['enrolled'][0]
        self.assertEqual(row['public_streams'], ['hymn'])
        self.assertEqual((row['mismatches'], row['reasons']), (['txt-invalid'], ['txt-invalid']))

    def test_ttl_and_negative_cache(self):
        resolver = FakeResolver(self.answers)
        browser = Browser(resolver, self.manifest, 'example.org', lambda: self.now)
        browser.browse(); browser.browse()
        self.assertEqual(len(resolver.calls), 3)
        self.now = 121
        browser.browse()
        self.assertEqual(len(resolver.calls), 5)
        resolver = FakeResolver({})
        browser = Browser(resolver, self.manifest, 'example.org', lambda: self.now)
        browser.browse(); browser.browse()
        self.assertEqual(len(resolver.calls), 1)
        self.now += 60
        browser.browse()
        self.assertEqual(len(resolver.calls), 2)

    def test_bounded_and_out_of_zone(self):
        self.answers[(SERVICE, 'PTR')] = Answer(tuple(f'cael{i}.{SERVICE}' for i in range(40)), 300)
        result = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()
        self.assertTrue(result['truncated'])
        self.assertEqual(result['stations'], [])
        self.answers[(SERVICE, 'PTR')] = Answer((INSTANCE,), 300)
        self.answers[(INSTANCE, 'SRV')] = Answer(((0, 0, 1, 'evil.other.org.'),), 120)
        result = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()
        self.assertEqual(result['stations'], [])
        row = result['enrolled'][0]
        self.assertNotIn('locators', row)
        self.assertEqual(row['reasons'], ['no-locator'])
        self.assertIn('srv-target', row['mismatches'])

    def test_invalid_domain(self):
        with self.assertRaises(ValueError):
            Browser(FakeResolver({}), self.manifest, 'example.org/evil')


class FindTests(unittest.TestCase):
    """Predicate search over the browse: what a station sings, as its manifest grant says (§13.1)."""

    def setUp(self):
        self.cael = StationEntry('cael', PUB, frozenset(),
                                 streams=('ops.alarm', 'ops.night.watch', 'hymn', 'ops.private'),
                                 public_streams=('ops.alarm', 'ops.night.watch', 'hymn'))
        self.rune = StationEntry('rune', PUB2, frozenset(), streams=('hymn', 'opsx.y'),
                                 public_streams=('hymn', 'opsx.y'))
        self.manifest = Manifest([self.cael, self.rune])
        self.answers = {
            (SERVICE, 'PTR'): Answer((INSTANCE, RUNE), 300),
            (INSTANCE, 'SRV'): Answer(((0, 0, 47113, 'cael.example.org.'),), 120),
            (INSTANCE, 'TXT'): Answer((('txtvers=1', f'sid={self.cael.key_id.hex()}', 'k=' + k_hint(PUB),
                                        'streams=ops.alarm,ops.night.watch,hymn'),), 120),
            (RUNE, 'SRV'): Answer(((0, 0, 9999, 'rune.example.org.'),), 120),
            (RUNE, 'TXT'): Answer((('txtvers=1', f'sid={self.rune.key_id.hex()}', 'k=' + k_hint(PUB2),
                                    'streams=hymn,opsx.y'),), 120),
        }

    def find(self, *where, resolver=None):
        resolver = resolver or FakeResolver(self.answers)
        return dns_browse.find('example.org', list(where), manifest=self.manifest, query=resolver.resolve)

    @staticmethod
    def names(result):
        return [row['station'] for row in result['stations']]

    def test_stream_glob_matches_public_streams_only(self):
        result = self.find('streams=ops.*')
        self.assertEqual(self.names(result), ['cael'])
        self.assertEqual(result['stations'][0]['matched_on'],
                         [{'key': 'streams', 'pattern': 'ops.*', 'values': ['ops.alarm', 'ops.night.watch'],
                           'values_truncated': False}])
        self.assertEqual(result['where'], [{'key': 'streams', 'pattern': 'ops.*'}])
        self.assertEqual((result['enrolled'], result['truncated']), ([], False))
        self.assertNotIn('ops.private', json.dumps(result))

    def test_glob_wildcards(self):
        self.assertEqual(self.names(self.find('streams=*')), ['cael', 'rune'])
        self.assertEqual(self.names(self.find('streams=hymn')), ['cael', 'rune'])
        self.assertEqual(self.names(self.find('streams=*.y')), ['rune'])
        # "?" is one character, and a pattern without a wildcard is the whole name.
        hit = self.find('streams=ops.?????')['stations']
        self.assertEqual([(r['station'], r['matched_on'][0]['values']) for r in hit], [('cael', ['ops.alarm'])])
        self.assertEqual(self.find('streams=ops')['stations'], [])
        self.assertEqual(self.find('streams=ops.alar')['stations'], [])

    def test_star_may_match_nothing_and_question_matches_exactly_one(self):
        self.assertEqual(self.names(self.find('streams=hymn*')), ['cael', 'rune'])
        self.assertEqual(self.names(self.find('streams=*hymn*')), ['cael', 'rune'])
        self.assertEqual(self.names(self.find('streams=?ymn')), ['cael', 'rune'])
        self.assertEqual(self.find('streams=hymn?')['stations'], [])
        self.assertEqual(self.find('streams=??hymn')['stations'], [])
        hit = self.find('streams=ops.*.watch')['stations']
        self.assertEqual([(r['station'], r['matched_on'][0]['values']) for r in hit], [('cael', ['ops.night.watch'])])
        self.assertEqual(self.find('streams=ops.*.alarm')['stations'], [])

    def test_a_glob_that_cannot_match_returns_at_once(self):
        # A tool may call find() in-process, before any DNS timeout applies, so matching must not backtrack.
        code = textwrap.dedent('''
            from canticle.dns_browse import Where
            from canticle.manifest import StationEntry
            names = ('ops.night.watch', 'a' * 31 + '.' + 'a' * 30)
            grant = StationEntry('cael', bytes.fromhex('%s'), frozenset(), streams=names, public_streams=names)
            for glob in ('*' * 30 + 'z', '*a' * 8 + '*z', '?*' * 20 + 'z'):
                assert Where.parse('streams=' + glob).values(grant) == [], glob
            print('ok')
        ''' % PUB.hex())
        package = str(Path(dns_browse.__file__).resolve().parents[1])
        done = subprocess.run([sys.executable, '-c', code], env={'PYTHONPATH': package, 'PYTHONDONTWRITEBYTECODE': '1'},
                              capture_output=True, text=True, timeout=10)
        self.assertEqual((done.returncode, done.stdout.strip()), (0, 'ok'), done.stderr)

    def test_hit_is_the_browse_row_plus_matched_on(self):
        rows = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()['stations']
        hit = dict(self.find('streams=ops.*')['stations'][0])
        hit.pop('matched_on')
        self.assertEqual(hit, rows[0])

    def test_find_output_is_the_browse_output_plus_where(self):
        browse = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()
        found = self.find('streams=ops.*')
        self.assertEqual(set(found) - set(browse), {'where'})
        self.assertEqual(set(browse), {'domain', 'stations', 'enrolled', 'truncated', 'authority'})
        self.assertEqual([found[k] for k in ('domain', 'truncated', 'authority')],
                         ['example.org.', False, 'local unsigned spike manifest; DNS is locator only'])
        self.assertEqual([browse[k] for k in ('domain', 'truncated', 'authority')],
                         [found[k] for k in ('domain', 'truncated', 'authority')])

    def test_exact_sid_and_k(self):
        rune_sid = self.rune.key_id.hex()
        result = self.find(f'sid={rune_sid}')
        self.assertEqual(self.names(result), ['rune'])
        self.assertEqual(result['stations'][0]['matched_on'],
                         [{'key': 'sid', 'pattern': rune_sid, 'values': [rune_sid], 'values_truncated': False}])
        # DNS-SD keys are case-insensitive (RFC 6763 §6.4); a key id is hex, so its digits are too.
        self.assertEqual(self.names(self.find(f'SiD={rune_sid.upper()}')), ['rune'])
        self.assertEqual(self.names(self.find('k=' + k_hint(PUB))), ['cael'])
        self.assertEqual(self.names(self.find('K=' + k_hint(PUB))), ['cael'])
        # Other values are exact: base64 is case-sensitive.
        other = k_hint(PUB)[:8] + k_hint(PUB)[8:-2].swapcase() + k_hint(PUB)[-2:]
        self.assertEqual(self.find('k=' + other)['stations'], [])

    def test_predicates_are_anded(self):
        rune_sid = self.rune.key_id.hex()
        result = self.find('streams=hymn', f'sid={rune_sid}')
        self.assertEqual(self.names(result), ['rune'])
        self.assertEqual([m['key'] for m in result['stations'][0]['matched_on']], ['streams', 'sid'])
        self.assertEqual(self.find('streams=ops.*', f'sid={rune_sid}')['stations'], [])
        # Each predicate is on the station: two stream predicates may match different streams.
        self.assertEqual(self.names(self.find('streams=ops.alarm', 'streams=hymn')), ['cael'])

    def test_no_match_is_an_empty_list_not_an_error(self):
        result = self.find('streams=nobody.*')
        self.assertEqual((result['stations'], result['enrolled'], result['truncated']), ([], [], False))

    def test_txt_never_adds_a_stream_or_a_key(self):
        bogus = '0000000000000000'
        self.answers[(RUNE, 'TXT')] = Answer((('txtvers=1', f'sid={bogus}', 'k=' + k_hint(PUB2),
                                               'streams=hymn,opsx.y,ops.secret'),), 120)
        self.assertEqual(self.names(self.find('streams=ops.*')), ['cael'])
        self.assertEqual(self.find(f'sid={bogus}')['stations'], [])
        # The grant's own key id still finds it; the disagreement is reported, as browse reports it, and a
        # TXT naming another key id is not this station's registration, so it is enrolled, not a place to listen.
        result = self.find(f'sid={self.rune.key_id.hex()}')
        self.assertEqual(result['stations'], [])
        row = result['enrolled'][0]
        self.assertEqual((row['station'], row['mismatches'], row['reasons']), ('rune', ['sid', 'streams'], ['sid']))

    def test_malformed_txt_is_enrolled_not_registered(self):
        sid = self.cael.key_id.hex()
        for txt in ((('streams=ops.alarm', f'sid={sid}', f'SID={sid}'),),   # a repeated key
                    ((('streams=' + 'x' * 5000),),),                         # oversized
                    (('streams=ops.alarm', 'k=�'),)):                   # not UTF-8
            self.answers[(INSTANCE, 'TXT')] = Answer(txt, 120)
            result = self.find('streams=ops.*')
            self.assertEqual(result['stations'], [])
            self.assertEqual([(e['station'], e['key_id'], e['reasons']) for e in result['enrolled']],
                             [('cael', sid, ['txt-invalid'])])
            self.assertNotIn('47113', json.dumps(result))  # no locator from a record that is not registered

    def test_only_matching_candidates_are_queried(self):
        self.answers[(RUNE, 'TXT')] = Answer(((('streams=' + 'x' * 5000),),), 120)
        resolver = FakeResolver(self.answers)
        result = self.find('streams=ops.*', resolver=resolver)
        self.assertEqual((self.names(result), result['enrolled']), (['cael'], []))
        self.assertEqual(resolver.calls, [(SERVICE, 'PTR'), (INSTANCE, 'SRV'), (INSTANCE, 'TXT')])

    def test_out_of_zone_instance_is_ignored_even_if_it_matches(self):
        self.answers[(SERVICE, 'PTR')] = Answer((ELSEWHERE,), 300)
        self.answers[(ELSEWHERE, 'SRV')] = self.answers[(INSTANCE, 'SRV')]
        self.answers[(ELSEWHERE, 'TXT')] = self.answers[(INSTANCE, 'TXT')]
        resolver = FakeResolver(self.answers)
        result = self.find('streams=ops.*', resolver=resolver)
        self.assertEqual((result['stations'], result['enrolled']), ([], []))
        self.assertEqual(resolver.calls, [(SERVICE, 'PTR')])

    def test_out_of_zone_srv_target_is_dropped(self):
        self.answers[(INSTANCE, 'SRV')] = Answer(((0, 0, 47113, 'cael.example.org.'),
                                                  (0, 0, 47113, 'relay.evilnet.org.')), 120)
        row = self.find('streams=ops.*')['stations'][0]
        self.assertEqual(row['locators'], [{'target': 'cael.example.org.', 'port': 47113, 'priority': 0, 'weight': 0}])
        self.assertIn('srv-target', row['mismatches'])
        self.assertNotIn('evilnet', json.dumps(row))

    def test_instance_cap_is_reported(self):
        filler = [f'x{i}.{SERVICE}' for i in range(40)]
        self.answers[(SERVICE, 'PTR')] = Answer(tuple(filler[:5] + [INSTANCE] + filler[5:]), 300)
        result = self.find('streams=ops.*')
        self.assertEqual((self.names(result), result['truncated']), (['cael'], True))
        # Past the cap, "no hit" says only that the first 32 instances had none.
        self.answers[(SERVICE, 'PTR')] = Answer(tuple(filler[:35] + [INSTANCE]), 300)
        result = self.find('streams=ops.*')
        self.assertEqual((result['stations'], result['truncated']), ([], True))

    def test_matching_sees_the_whole_public_catalog_and_bounds_what_it_prints(self):
        many = tuple(f's{i:02d}' for i in range(40)) + ('ops.late',)
        wide = StationEntry('cael', PUB, frozenset(), streams=many, public_streams=many)
        self.manifest = Manifest([wide, self.rune])
        row = self.find('streams=ops.*')['stations'][0]
        self.assertTrue(row['public_streams_truncated'])
        self.assertNotIn('ops.late', row['public_streams'])
        self.assertEqual(row['matched_on'][0]['values'], ['ops.late'])
        values = self.find('streams=s*')['stations'][0]['matched_on'][0]
        self.assertEqual((len(values['values']), values['values_truncated']), (dns_browse.MAX_PUBLIC_STREAMS, True))
        values = self.find('streams=s0?')['stations'][0]['matched_on'][0]   # s00..s09: ten
        self.assertEqual((len(values['values']), values['values_truncated']), (10, False))
        exactly = tuple(f's{i:02d}' for i in range(dns_browse.MAX_PUBLIC_STREAMS))
        self.manifest = Manifest([StationEntry('cael', PUB, frozenset(), streams=exactly, public_streams=exactly)])
        values = self.find('streams=s*')['stations'][0]['matched_on'][0]
        self.assertEqual((len(values['values']), values['values_truncated']), (dns_browse.MAX_PUBLIC_STREAMS, False))

    def test_invalid_predicates_are_refused_before_any_query(self):
        resolver = FakeResolver(self.answers)
        for bad in ('streams', '=ops.*', 'streams=', 'class=alarm', 'mode=lease', 'txtvers=1', 'station=cael',
                    'streams=OPS.*', 'streams=ops.[ab]', 'streams=ops alarm', 'streams=' + 'a' * 65,
                    'sid=xyz', 'sid=' + 'a' * 15, 'sid=*', 'k=ed25519:bogus', 'k=' + k_hint(PUB)[8:],
                    'k=ed25519:' + base64.b64encode(b'\x00' * 31).decode(), 'k=' + non_canonical(k_hint(PUB)),
                    '\u212a=' + k_hint(PUB), 'ſtreams=*'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.find(bad, resolver=resolver)
        with self.assertRaises(ValueError):
            self.find(resolver=resolver)
        with self.assertRaises(ValueError):
            self.find(*['streams=*'] * (dns_browse.MAX_WHERE + 1), resolver=resolver)
        with self.assertRaises(ValueError):
            dns_browse.find('example.org', 'streams=*', manifest=self.manifest, query=resolver.resolve)
        self.assertEqual(resolver.calls, [])

    def test_a_where_built_directly_is_checked_as_parsed(self):
        resolver = FakeResolver(self.answers)
        for bad in (('txtvers', '1'), ('streams', 'OPS.*'), ('sid', 'xyz'), ('k', 'bogus'),
                    ('k', non_canonical(k_hint(PUB)))):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                dns_browse.find('example.org', [dns_browse.Where(*bad)], manifest=self.manifest,
                                query=resolver.resolve)
        self.assertEqual(resolver.calls, [])
        rune_sid = self.rune.key_id.hex()
        self.assertEqual(dns_browse.Where('SID', rune_sid.upper()), dns_browse.Where.parse(f'sid={rune_sid}'))
        self.assertEqual(self.names(self.find(dns_browse.Where('SID', rune_sid.upper()))), ['rune'])

    def test_find_keeps_browse_domain_rules(self):
        for domain in ('example.org/evil', 'local', 'lan.local'):
            with self.subTest(domain=domain), self.assertRaises(ValueError):
                dns_browse.find(domain, ['streams=*'], manifest=self.manifest, query=FakeResolver({}).resolve)


class FindCliTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.fleet = Path(tmp.name) / 'fleet.json'
        cael = StationEntry('cael', PUB, frozenset(), streams=('ops.alarm', 'hymn'), public_streams=('ops.alarm',))
        self.fleet.write_text(json.dumps(Manifest([cael]).to_json()))
        self.answers = {
            (SERVICE, 'PTR'): Answer((INSTANCE,), 300),
            (INSTANCE, 'SRV'): Answer(((0, 0, 47113, 'cael.example.org.'),), 120),
            (INSTANCE, 'TXT'): Answer((('txtvers=1', f'sid={cael.key_id.hex()}', 'streams=ops.alarm'),), 120),
        }

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.object(dns_browse, 'DnsPythonResolver', lambda *_: FakeResolver(self.answers)), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(['dns-find', '--domain', 'example.org', '--manifest', str(self.fleet), *argv])
        return code, out.getvalue(), err.getvalue()

    def test_prints_hits_as_json(self):
        code, out, _ = self.run_cli('--where', 'streams=ops.*', '--where', 'STREAMS=*.alarm')
        self.assertEqual(code, 0)
        result = json.loads(out)
        self.assertEqual([r['station'] for r in result['stations']], ['cael'])
        self.assertEqual([m['pattern'] for m in result['stations'][0]['matched_on']], ['ops.*', '*.alarm'])

    def test_no_match_exits_zero(self):
        code, out, _ = self.run_cli('--where', 'streams=hymn')
        self.assertEqual((code, json.loads(out)['stations']), (0, []))

    def test_a_bad_predicate_exits_one(self):
        code, out, err = self.run_cli('--where', 'class=alarm')
        self.assertEqual((code, out), (1, ''))
        self.assertIn('dns-find: ', err)

    def test_where_is_required(self):
        err = io.StringIO()
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(err):
            main(['dns-find', '--domain', 'example.org', '--manifest', str(self.fleet)])
        self.assertIn('required: --where', err.getvalue())


class RegistrationContractTests(unittest.TestCase):
    """#217: enrolled is not registered.

    A PTR says the zone enrolled a station. Its SRV and a valid §13.2 TXT together say it is registered:
    a place to listen. A lapsed lease leaves the PTR alone (the planned sweeper removes SRV and TXT and
    keeps the PTR, bootstrap#1906), so `stations` lists registered stations only, and every other enrolled
    candidate goes in `enrolled`, with the reasons it is not registered and no locator.
    """

    def setUp(self):
        self.cael = StationEntry('cael', PUB, frozenset(), streams=('ops.alarm', 'hymn', 'ops.private'),
                                 public_streams=('ops.alarm', 'hymn'))
        self.rune = StationEntry('rune', PUB2, frozenset(), streams=('hymn',), public_streams=('hymn',))
        self.manifest = Manifest([self.cael, self.rune])
        self.sid = self.cael.key_id.hex()
        self.srv = Answer(((0, 0, 47113, 'cael.example.org.'),), 120)
        self.answers = {
            (SERVICE, 'PTR'): Answer((INSTANCE,), 300),
            (INSTANCE, 'SRV'): self.srv,
            (INSTANCE, 'TXT'): self.txt('txtvers=1', f'sid={self.sid}', 'k=' + k_hint(PUB), 'streams=ops.alarm,hymn'),
        }

    @staticmethod
    def txt(*strings):
        return Answer((strings,), 120)

    def outputs(self, where='streams=hymn'):
        """The browse and the find over the same answers; FakeResolver answers an absent name as empty."""
        browse = Browser(FakeResolver(self.answers), self.manifest, 'example.org').browse()
        found = dns_browse.find('example.org', [where], manifest=self.manifest, query=FakeResolver(self.answers).resolve)
        return {'dns-browse': browse, 'dns-find': found}

    def assert_enrolled(self, reasons, mismatches=()):
        for command, result in self.outputs().items():
            with self.subTest(command=command):
                self.assertEqual(result['stations'], [])
                self.assertEqual([(e['station'], e['key_id'], e['reasons']) for e in result['enrolled']],
                                 [('cael', self.sid, reasons)])
                self.assertEqual(result['enrolled'][0]['mismatches'], list(mismatches))
                self.assertEqual(result['enrolled'][0]['public_streams'], ['ops.alarm', 'hymn'])
                self.assertNotIn('locators', result['enrolled'][0])
                self.assertNotIn('47113', json.dumps(result))   # no locator from a record that is not registered
                self.assertNotIn('ops.private', json.dumps(result))

    def test_ptr_srv_and_valid_txt_is_registered(self):
        for command, result in self.outputs().items():
            with self.subTest(command=command):
                self.assertEqual([r['station'] for r in result['stations']], ['cael'])
                self.assertEqual(result['stations'][0]['locators'],
                                 [{'target': 'cael.example.org.', 'port': 47113, 'priority': 0, 'weight': 0}])
                self.assertEqual(result['stations'][0]['mismatches'], [])
                self.assertNotIn('reasons', result['stations'][0])
                self.assertEqual(result['enrolled'], [])

    def test_ptr_only_is_enrolled_not_registered(self):
        del self.answers[(INSTANCE, 'SRV')], self.answers[(INSTANCE, 'TXT')]
        self.assert_enrolled(['srv-absent', 'txt-absent'])

    def test_partial_or_invalid_records_are_enrolled_with_their_reasons(self):
        sid, whole = self.sid, ('txtvers=1', f'sid={self.sid}', 'k=' + k_hint(PUB), 'streams=ops.alarm,hymn')
        rows = [
            # name, SRV (None: absent), TXT (None: absent), reasons, mismatches
            ('srv only', self.srv, None, ['txt-absent'], []),
            ('txt only', None, self.txt(*whole), ['srv-absent'], []),
            ('sid of another key', self.srv, self.txt('txtvers=1', 'sid=0000000000000000', 'streams=ops.alarm,hymn'),
             ['sid'], ['sid']),
            ('sid not a key id', self.srv, self.txt('txtvers=1', 'sid=cael', 'streams=ops.alarm,hymn'), ['sid'], ['sid']),
            ('sid absent', self.srv, self.txt('txtvers=1', 'streams=ops.alarm,hymn'), ['sid-absent'], []),
            ('k of another key', self.srv, self.txt('txtvers=1', f'sid={sid}', 'k=' + k_hint(PUB2), 'streams=ops.alarm,hymn'),
             ['k'], ['k']),
            ('txtvers absent', self.srv, self.txt(f'sid={sid}', 'streams=ops.alarm,hymn'), ['txtvers'], []),
            ('txtvers 2', self.srv, self.txt('txtvers=2', f'sid={sid}', 'streams=ops.alarm,hymn'), ['txtvers'], []),
            ('streams absent', self.srv, self.txt('txtvers=1', f'sid={sid}'), ['streams-absent'], []),
            ('repeated key', self.srv, self.txt('txtvers=1', f'sid={sid}', f'SID={sid}', 'streams=ops.alarm,hymn'),
             ['txt-invalid'], ['txt-invalid']),
            # The record shape from before §13.2: no txtvers, no sid, no streams.
            ('pre-§13.2 record', self.srv, self.txt('station=cael', 'proto=udp'),
             ['sid-absent', 'streams-absent', 'txtvers'], []),
            ('srv target out of zone', Answer(((0, 0, 47113, 'relay.evilnet.org.'),), 120), self.txt(*whole),
             ['no-locator'], ['srv-target']),
            ('srv port 0', Answer(((0, 0, 0, 'cael.example.org.'),), 120), self.txt(*whole), ['no-locator'], ['srv-target']),
            # Several TXT RRs: keys are never merged across RRs, and more than one RR is never registered.
            # Two partial RRs that only together hold txtvers, sid and streams (review 6172164860):
            ('split across two RRs', self.srv, Answer((('txtvers=1', f'sid={sid}'), ('streams=ops.alarm,hymn',)), 120),
             ['txt-ambiguous'], []),
            ('valid RR plus a junk RR', self.srv, Answer((whole, ('junk',)), 120), ['txt-ambiguous'], []),
            ('two valid RRs that differ', self.srv, Answer((whole, whole + ('carrier=1000',)), 120), ['txt-ambiguous'], []),
            ('valid RR plus an RR of another sid', self.srv,
             Answer((whole, ('txtvers=1', 'sid=0000000000000000', 'streams=ops.alarm,hymn')), 120),
             ['txt-ambiguous'], ['sid']),
            ('valid RR plus a malformed RR', self.srv, Answer((whole, ('streams=' + 'x' * 5000,)), 120),
             ['txt-ambiguous', 'txt-invalid'], ['txt-invalid']),
        ]
        for name, srv, txt, reasons, mismatches in rows:
            with self.subTest(row=name):
                for kind, answer in (('SRV', srv), ('TXT', txt)):
                    if answer is None:
                        self.answers.pop((INSTANCE, kind), None)
                    else:
                        self.answers[(INSTANCE, kind)] = answer
                self.assert_enrolled(reasons, mismatches)

    def test_control_one_valid_txt_rr_among_other_records_is_registered(self):
        # The per-RR rule counts TXT RRs only: the SRV RRset may hold several records.
        self.answers[(INSTANCE, 'SRV')] = Answer(((0, 0, 47113, 'cael.example.org.'), (1, 0, 47114, 'cael.example.org.')), 120)
        for command, result in self.outputs().items():
            with self.subTest(command=command):
                self.assertEqual([(r['station'], len(r['locators'])) for r in result['stations']], [('cael', 2)])
                self.assertEqual(result['enrolled'], [])

    def test_control_a_streams_disagreement_alone_stays_registered(self):
        # The manifest names the catalog and TXT never adds a stream, so `streams` is an alert, not a lapse.
        self.answers[(INSTANCE, 'TXT')] = self.txt('txtvers=1', f'sid={self.sid}', 'streams=ops.alarm,hymn,ops.private')
        for command, result in self.outputs().items():
            with self.subTest(command=command):
                self.assertEqual([(r['station'], r['mismatches']) for r in result['stations']], [('cael', ['streams'])])
                self.assertEqual(result['enrolled'], [])
                self.assertNotIn('ops.private', json.dumps(result))

    def test_registered_and_enrolled_side_by_side(self):
        self.answers[(SERVICE, 'PTR')] = Answer((RUNE, INSTANCE), 300)   # rune's lease lapsed: PTR only
        for command, result in self.outputs().items():
            with self.subTest(command=command):
                self.assertEqual([r['station'] for r in result['stations']], ['cael'])
                self.assertEqual([(e['station'], e['reasons']) for e in result['enrolled']],
                                 [('rune', ['srv-absent', 'txt-absent'])])

    def test_find_lists_only_matching_enrolled_stations_and_asks_only_for_theirs(self):
        self.answers[(SERVICE, 'PTR')] = Answer((RUNE, INSTANCE), 300)
        del self.answers[(INSTANCE, 'SRV')], self.answers[(INSTANCE, 'TXT')]
        resolver = FakeResolver(self.answers)
        result = dns_browse.find('example.org', ['streams=ops.*'], manifest=self.manifest, query=resolver.resolve)
        self.assertEqual(result['stations'], [])
        self.assertEqual([(e['station'], e['matched_on'][0]['values']) for e in result['enrolled']],
                         [('cael', ['ops.alarm'])])
        self.assertEqual(resolver.calls, [(SERVICE, 'PTR'), (INSTANCE, 'SRV'), (INSTANCE, 'TXT')])

    def test_find_entries_are_the_browse_entries_plus_matched_on(self):
        self.answers[(SERVICE, 'PTR')] = Answer((RUNE, INSTANCE), 300)
        outputs = self.outputs()
        for key in ('stations', 'enrolled'):
            with self.subTest(key=key):
                found = [dict(entry) for entry in outputs['dns-find'][key]]
                for entry in found:
                    entry.pop('matched_on')
                self.assertEqual(found, outputs['dns-browse'][key])


SOA_RDATA = 'ns.example.org. hostmaster.example.org. 2026120201 3600 600 86400 30'


def fake_dnspython(outcome):
    """Stand-ins for the dnspython names DnsPythonResolver uses, so its answer handling runs with no
    dnspython and no network. `outcome(name, kind)` returns a reply or raises one of the exceptions."""
    exception = types.ModuleType('dns.exception')
    resolver = types.ModuleType('dns.resolver')
    rdatatype = types.ModuleType('dns.rdatatype')
    rdatatype.SOA = 6

    class DNSException(Exception):
        pass

    class Timeout(DNSException):
        pass

    class NoNameservers(DNSException):   # what dnspython raises when every server says SERVFAIL
        pass

    class NXDOMAIN(DNSException):
        def __init__(self, response):
            super().__init__('NXDOMAIN')
            self._responses = {'qname': response}

        def responses(self):
            return self._responses

    class NoAnswer(DNSException):
        def __init__(self, response):
            super().__init__('NoAnswer')
            self._response = response

        def response(self):
            return self._response

    class Resolver:
        def resolve(self, name, kind, lifetime):
            return outcome(name, kind)

    exception.DNSException, exception.Timeout = DNSException, Timeout
    resolver.NXDOMAIN, resolver.NoAnswer, resolver.NoNameservers, resolver.Resolver = (
        NXDOMAIN, NoAnswer, NoNameservers, Resolver)
    package = types.ModuleType('dns')
    package.exception, package.resolver, package.rdatatype = exception, resolver, rdatatype
    return {'dns': package, 'dns.exception': exception, 'dns.resolver': resolver, 'dns.rdatatype': rdatatype}


class FakeRRset(list):
    def __init__(self, name, rdtype, ttl, rdatas):
        super().__init__(rdatas)
        self.name, self.rdtype, self.ttl = name, rdtype, ttl


def soa_response(owner, ttl=300, minimum=30):
    """A negative reply whose authority section holds one SOA, owned by `owner`."""
    return types.SimpleNamespace(authority=[FakeRRset(owner, 6, ttl, [types.SimpleNamespace(minimum=minimum)])])


class Reply(list):
    """A positive dnspython answer: its rdatas, and the rrset TTL."""

    def __init__(self, ttl, rdatas):
        super().__init__(rdatas)
        self.rrset = types.SimpleNamespace(ttl=ttl)


class NegativeAnswerTests(unittest.TestCase):
    """#217: a negative answer says "no stations" only under the browsed zone's own SOA.

    Through a resolver that does not serve the zone, the PTR comes back NXDOMAIN under the root's SOA:
    that is "I don't know this zone", an error. At the zone's own servers it comes back under the
    zone's SOA, and only that means there are none.
    """

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.fleet = Path(tmp.name) / 'fleet.json'
        self.cael = StationEntry('cael', PUB, frozenset(), streams=('ops.alarm',), public_streams=('ops.alarm',))
        self.fleet.write_text(json.dumps(Manifest([self.cael]).to_json()))
        self.outcomes = {}

    def outcome(self, name, kind):
        found = self.outcomes[(name, kind)]
        if isinstance(found, BaseException):
            raise found
        return found

    def negative(self, dns, form, owner):
        """`form` is 'nxdomain' or 'nodata'; `owner` the authority SOA's owner, or None for no SOA."""
        response = soa_response(owner) if owner is not None else types.SimpleNamespace(authority=[])
        return dns['dns.resolver'].NXDOMAIN(response) if form == 'nxdomain' else dns['dns.resolver'].NoAnswer(response)

    def run_cli(self, command, dns):
        out, err = io.StringIO(), io.StringIO()
        argv = [command, '--domain', 'example.org', '--manifest', str(self.fleet)]
        if command == 'dns-find':
            argv += ['--where', 'streams=ops.*']
        with mock.patch.dict(sys.modules, dns), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_negative_under_a_foreign_soa_is_an_error(self):
        dns = fake_dnspython(self.outcome)
        for command in ('dns-find', 'dns-browse'):
            for form in ('nxdomain', 'nodata'):
                for owner in ('.', 'org.', 'evilnet.org.', 'other.example.org.'):
                    with self.subTest(command=command, form=form, owner=owner):
                        self.outcomes[(SERVICE, 'PTR')] = self.negative(dns, form, owner)
                        code, out, err = self.run_cli(command, dns)
                        self.assertEqual((code, out), (1, ''), err)
                        self.assertIn(f'{command}: DNS PTR {SERVICE}: negative answer under the SOA of {owner!r}', err)

    def test_negative_with_no_soa_is_an_error(self):
        dns = fake_dnspython(self.outcome)
        for form in ('nxdomain', 'nodata'):
            with self.subTest(form=form):
                self.outcomes[(SERVICE, 'PTR')] = self.negative(dns, form, None)
                code, out, err = self.run_cli('dns-find', dns)
                self.assertEqual((code, out), (1, ''), err)
                self.assertIn(f'dns-find: DNS PTR {SERVICE}: negative answer with no SOA', err)

    def test_resolver_raises_a_named_error_carrying_the_soa_owner(self):
        dns = fake_dnspython(self.outcome)
        self.outcomes[(SERVICE, 'PTR')] = self.negative(dns, 'nxdomain', '.')
        with mock.patch.dict(sys.modules, dns):
            resolver = dns_browse.DnsPythonResolver('Example.ORG.')
            with self.assertRaises(dns_browse.ForeignNegativeAnswer) as caught:
                dns_browse.find('example.org', ['streams=*'], manifest=Manifest([self.cael]), query=resolver.resolve)
        self.assertIsInstance(caught.exception, RuntimeError)   # callers that catch RuntimeError still stop
        self.assertEqual((caught.exception.name, caught.exception.kind, caught.exception.soa_owner,
                          caught.exception.zone), (SERVICE, 'PTR', '.', 'example.org.'))

    def test_control_negative_under_the_zones_own_soa_is_no_stations(self):
        dns = fake_dnspython(self.outcome)
        # The zone itself, any case, or a zone cut below it that holds the queried name.
        for form in ('nxdomain', 'nodata'):
            for owner in ('example.org.', 'Example.ORG.', '_udp.example.org.', '_canticle._udp.example.org.'):
                with self.subTest(form=form, owner=owner):
                    self.outcomes[(SERVICE, 'PTR')] = self.negative(dns, form, owner)
                    code, out, err = self.run_cli('dns-find', dns)
                    self.assertEqual((code, err), (0, ''))
                    self.assertEqual((json.loads(out)['stations'], json.loads(out)['truncated']), ([], False))

    def test_control_negative_ttl_still_comes_from_the_soa(self):
        dns = fake_dnspython(self.outcome)
        self.outcomes[(SERVICE, 'PTR')] = dns['dns.resolver'].NXDOMAIN(soa_response('example.org.', ttl=300, minimum=17))
        with mock.patch.dict(sys.modules, dns):
            self.assertEqual(dns_browse.DnsPythonResolver('example.org').resolve(SERVICE, 'PTR'), Answer((), 17))

    def test_negative_ttl_with_the_top_bit_set_reads_as_zero(self):
        # RFC 2181 §8, as the TypeScript reader does: a MINIMUM (or SOA TTL) with the top bit set is 0,
        # so the empty answer is not cached, rather than cached for the other field's value.
        dns = fake_dnspython(self.outcome)
        for ttl, minimum in ((300, 0x80000005), (0x80000001, 17), (0xFFFFFFFF, 0xFFFFFFFF)):
            with self.subTest(ttl=ttl, minimum=minimum):
                self.outcomes[(SERVICE, 'PTR')] = dns['dns.resolver'].NXDOMAIN(
                    soa_response('example.org.', ttl=ttl, minimum=minimum))
                with mock.patch.dict(sys.modules, dns):
                    self.assertEqual(dns_browse.DnsPythonResolver('example.org').resolve(SERVICE, 'PTR'), Answer((), 0))

    def test_control_negative_ttl_just_under_the_top_bit_is_kept(self):
        dns = fake_dnspython(self.outcome)
        self.outcomes[(SERVICE, 'PTR')] = dns['dns.resolver'].NXDOMAIN(
            soa_response('example.org.', ttl=0x7FFFFFFF, minimum=0x7FFFFFFF))
        with mock.patch.dict(sys.modules, dns):
            self.assertEqual(dns_browse.DnsPythonResolver('example.org').resolve(SERVICE, 'PTR'), Answer((), 0x7FFFFFFF))

    def test_control_positive_answer_is_unchanged(self):
        dns = fake_dnspython(self.outcome)
        sid = self.cael.key_id.hex()
        self.outcomes = {
            (SERVICE, 'PTR'): Reply(300, [types.SimpleNamespace(target=INSTANCE)]),
            (INSTANCE, 'SRV'): Reply(120, [types.SimpleNamespace(priority=0, weight=0, port=47113,
                                                                  target='cael.example.org.')]),
            (INSTANCE, 'TXT'): Reply(120, [types.SimpleNamespace(strings=(b'txtvers=1', f'sid={sid}'.encode(),
                                                                         b'streams=ops.alarm'))]),
        }
        code, out, err = self.run_cli('dns-find', dns)
        self.assertEqual((code, err), (0, ''))
        row = json.loads(out)['stations'][0]
        self.assertEqual((row['station'], row['locators'], row['mismatches'], row['ttl']),
                         ('cael', [{'target': 'cael.example.org.', 'port': 47113, 'priority': 0, 'weight': 0}], [], 120))
        # #217: a station whose SRV and TXT are absent under the zone's own SOA (a lapsed lease: the sweeper
        # keeps the PTR) is enrolled, not registered. It is not in `stations`, and `enrolled` gives no locator.
        self.outcomes[(INSTANCE, 'SRV')] = self.negative(dns, 'nodata', 'example.org.')
        self.outcomes[(INSTANCE, 'TXT')] = self.negative(dns, 'nxdomain', 'example.org.')
        code, out, err = self.run_cli('dns-find', dns)
        self.assertEqual((code, err), (0, ''))
        result = json.loads(out)
        self.assertEqual(result['stations'], [])
        self.assertEqual([(e['station'], e['reasons']) for e in result['enrolled']],
                         [('cael', ['srv-absent', 'txt-absent'])])
        self.assertNotIn('locators', result['enrolled'][0])

    def positive(self):
        sid = self.cael.key_id.hex()
        return {
            (SERVICE, 'PTR'): Reply(300, [types.SimpleNamespace(target=INSTANCE)]),
            (INSTANCE, 'SRV'): Reply(120, [types.SimpleNamespace(priority=0, weight=0, port=47113,
                                                                  target='cael.example.org.')]),
            (INSTANCE, 'TXT'): Reply(120, [types.SimpleNamespace(strings=(b'txtvers=1', f'sid={sid}'.encode(),
                                                                         b'streams=ops.alarm'))]),
        }

    def test_ptr_only_is_enrolled_in_both_commands(self):
        dns = fake_dnspython(self.outcome)
        self.outcomes = self.positive()
        self.outcomes[(INSTANCE, 'SRV')] = self.negative(dns, 'nxdomain', 'example.org.')
        self.outcomes[(INSTANCE, 'TXT')] = self.negative(dns, 'nodata', 'Example.ORG.')
        for command in ('dns-find', 'dns-browse'):
            with self.subTest(command=command):
                code, out, err = self.run_cli(command, dns)
                self.assertEqual((code, err), (0, ''))
                result = json.loads(out)
                self.assertEqual(result['stations'], [])
                self.assertEqual([(e['station'], e['reasons']) for e in result['enrolled']],
                                 [('cael', ['srv-absent', 'txt-absent'])])

    def test_txt_split_across_two_rrs_is_enrolled_in_both_commands(self):
        # Through the real DnsPythonResolver, which keeps each TXT RR as its own tuple (review 6172164860).
        dns = fake_dnspython(self.outcome)
        sid = self.cael.key_id.hex()
        self.outcomes = self.positive()
        self.outcomes[(INSTANCE, 'TXT')] = Reply(120, [types.SimpleNamespace(strings=(b'txtvers=1', f'sid={sid}'.encode())),
                                                       types.SimpleNamespace(strings=(b'streams=ops.alarm',))])
        for command in ('dns-find', 'dns-browse'):
            with self.subTest(command=command):
                code, out, err = self.run_cli(command, dns)
                self.assertEqual((code, err), (0, ''))
                result = json.loads(out)
                self.assertEqual(result['stations'], [])
                self.assertEqual([(e['station'], e['reasons']) for e in result['enrolled']], [('cael', ['txt-ambiguous'])])
                self.assertNotIn('47113', out)

    def test_control_an_instance_query_that_fails_is_an_error_never_enrolled(self):
        # A foreign or missing SOA, a timeout or SERVFAIL on SRV or TXT says nothing about the registration.
        dns = fake_dnspython(self.outcome)
        failures = {
            'foreign soa': lambda: self.negative(dns, 'nxdomain', '.'),
            'no soa': lambda: self.negative(dns, 'nodata', None),
            'timeout': lambda: dns['dns.exception'].Timeout('timed out'),
            'servfail': lambda: dns['dns.resolver'].NoNameservers('SERVFAIL'),
        }
        for command in ('dns-find', 'dns-browse'):
            for kind in ('SRV', 'TXT'):
                for label, failure in failures.items():
                    with self.subTest(command=command, kind=kind, failure=label):
                        self.outcomes = self.positive()
                        self.outcomes[(INSTANCE, kind)] = failure()
                        code, out, err = self.run_cli(command, dns)
                        self.assertEqual((code, out), (1, ''))
                        self.assertIn(f'{command}: DNS {kind} {INSTANCE}: ', err)

    def test_control_timeout_and_servfail_are_errors(self):
        dns = fake_dnspython(self.outcome)
        for failure in (dns['dns.exception'].Timeout('timed out'), dns['dns.resolver'].NoNameservers('SERVFAIL')):
            with self.subTest(failure=type(failure).__name__):
                self.outcomes[(SERVICE, 'PTR')] = failure
                code, out, err = self.run_cli('dns-find', dns)
                self.assertEqual((code, out), (1, ''))
                self.assertIn(f'dns-find: DNS PTR {SERVICE}: ', err)
                self.assertNotIn('negative answer', err)


class ZeroTtlTests(unittest.TestCase):
    """A TTL of 0 means "don't cache" (RFC 1035 §3.2.1, RFC 2308 §5), so it is kept as 0: the answer is not
    cached, and a row that rests on it reports `ttl` 0. MAX_TTL and NEGATIVE_TTL only ever lower a TTL.
    The same rule as #224's Node `canticle_discover`.
    """

    def setUp(self):
        self.cael = StationEntry('cael', PUB, frozenset(), streams=('ops.alarm',), public_streams=('ops.alarm',))
        self.manifest = Manifest([self.cael])
        self.now = 0
        self.sid = self.cael.key_id.hex()

    def answers(self, ptr=300, srv=120, txt=120):
        return {
            (SERVICE, 'PTR'): Answer((INSTANCE,), ptr),
            (INSTANCE, 'SRV'): Answer(((0, 0, 47113, 'cael.example.org.'),), srv),
            (INSTANCE, 'TXT'): Answer((('txtvers=1', f'sid={self.sid}', 'streams=ops.alarm'),), txt),
        }

    def browse_twice(self, resolver):
        browser = Browser(resolver, self.manifest, 'example.org', lambda: self.now)
        first, second = browser.browse(), browser.browse()
        return first, second, browser

    def test_positive_ttl_zero_is_not_cached_and_reported_as_zero(self):
        for kind, name in (('PTR', SERVICE), ('SRV', INSTANCE), ('TXT', INSTANCE)):
            with self.subTest(kind=kind):
                resolver = FakeResolver(self.answers(**{kind.lower(): 0}))
                first, second, browser = self.browse_twice(resolver)
                for result in (first, second):
                    self.assertEqual([(r['station'], r['ttl']) for r in result['stations']], [('cael', 0)])
                # Asked again on the second browse (not cached); the others came from the cache.
                self.assertEqual(resolver.calls.count((name, kind)), 2)
                self.assertEqual(len(resolver.calls), 4)
                self.assertNotIn((name.lower(), kind), browser.cache)

    def test_control_nonzero_ttl_is_cached_until_it_expires(self):
        resolver = FakeResolver(self.answers(srv=1))
        first, second, browser = self.browse_twice(resolver)
        self.assertEqual((first['stations'][0]['ttl'], len(resolver.calls)), (1, 3))
        self.now = 1   # the 1 s SRV entry has expired; PTR and TXT have not
        browser.browse()
        self.assertEqual(resolver.calls[3:], [(INSTANCE, 'SRV')])

    def test_control_caps_only_lower_a_ttl(self):
        resolver = FakeResolver(self.answers(ptr=86400, srv=3600, txt=dns_browse.MAX_TTL - 1))
        row = Browser(resolver, self.manifest, 'example.org').browse()['stations'][0]
        self.assertEqual(row['ttl'], dns_browse.MAX_TTL - 1)
        resolver = FakeResolver({(SERVICE, 'PTR'): Answer((), 3600)})
        browser = Browser(resolver, self.manifest, 'example.org', lambda: self.now)
        browser.browse()
        self.assertEqual(browser.cache[(SERVICE, 'PTR')][1].ttl, dns_browse.NEGATIVE_TTL)

    def through_dnspython(self, owner_ttl, minimum, kind):
        """Browse twice through the real DnsPythonResolver, `kind` answered NXDOMAIN under the zone's own SOA
        with the given SOA TTL and minimum; returns the two results and how often each name was resolved."""
        calls = []
        outcomes = {
            (SERVICE, 'PTR'): Reply(300, [types.SimpleNamespace(target=INSTANCE)]),
            (INSTANCE, 'SRV'): Reply(120, [types.SimpleNamespace(priority=0, weight=0, port=47113,
                                                                  target='cael.example.org.')]),
            (INSTANCE, 'TXT'): Reply(120, [types.SimpleNamespace(strings=(b'txtvers=1', f'sid={self.sid}'.encode(),
                                                                         b'streams=ops.alarm'))]),
        }

        def outcome(name, kind_asked):
            calls.append((name, kind_asked))
            found = outcomes[(name, kind_asked)]
            if (name, kind_asked) == target:
                raise dns['dns.resolver'].NXDOMAIN(soa_response('example.org.', ttl=owner_ttl, minimum=minimum))
            return found

        dns = fake_dnspython(outcome)
        target = (SERVICE if kind == 'PTR' else INSTANCE, kind)
        with mock.patch.dict(sys.modules, dns):
            first, second, _ = self.browse_twice(dns_browse.DnsPythonResolver('example.org'))
        return first, second, calls.count(target)

    def test_verified_negative_with_soa_ttl_or_minimum_zero_is_not_cached(self):
        for kind in ('PTR', 'SRV', 'TXT'):
            for owner_ttl, minimum in ((0, 30), (300, 0)):
                with self.subTest(kind=kind, soa_ttl=owner_ttl, minimum=minimum):
                    first, second, asked = self.through_dnspython(owner_ttl, minimum, kind)
                    self.assertEqual(asked, 2)
                    if kind == 'PTR':
                        self.assertEqual((second['stations'], second['enrolled']), ([], []))
                    else:
                        self.assertEqual([(e['station'], e['ttl']) for e in second['enrolled']], [('cael', 0)])

    def test_control_verified_negative_with_nonzero_ttl_is_cached(self):
        for kind in ('PTR', 'SRV'):
            with self.subTest(kind=kind):
                first, second, asked = self.through_dnspython(300, 17, kind)
                self.assertEqual(asked, 1)
                if kind == 'SRV':
                    self.assertEqual(second['enrolled'][0]['ttl'], 17)


try:
    import dns.message as _dns_message  # noqa: F401  (optional; CI installs no dnspython)
    HAVE_DNSPYTHON = True
except ImportError:
    HAVE_DNSPYTHON = False


@unittest.skipUnless(HAVE_DNSPYTHON, 'dnspython is not installed; NegativeAnswerTests cover the logic without it')
class RealDnspythonShapeTests(unittest.TestCase):
    """The same rule against real dnspython exceptions and messages (no network), so the stand-ins above
    can't drift from the library's shape unnoticed."""

    def negative(self, owner, rcode):
        import dns.message
        import dns.name
        import dns.rcode
        import dns.resolver
        import dns.rrset
        query = dns.message.make_query(SERVICE, 'PTR')
        response = dns.message.make_response(query)
        response.set_rcode(getattr(dns.rcode, rcode))
        response.authority.append(dns.rrset.from_text(owner, 300, 'IN', 'SOA', SOA_RDATA))
        qname = dns.name.from_text(SERVICE)
        if rcode == 'NXDOMAIN':
            return dns.resolver.NXDOMAIN(qnames=[qname], responses={qname: response})
        return dns.resolver.NoAnswer(response=response)

    def resolve(self, failure):
        resolver = dns_browse.DnsPythonResolver('example.org')
        resolver.resolver.resolve = mock.Mock(side_effect=failure)
        return resolver.resolve(SERVICE, 'PTR')

    def test_foreign_soa_raises_and_own_soa_is_empty(self):
        for rcode in ('NXDOMAIN', 'NOERROR'):
            with self.subTest(rcode=rcode):
                with self.assertRaises(dns_browse.ForeignNegativeAnswer) as caught:
                    self.resolve(self.negative('.', rcode))
                self.assertEqual(caught.exception.soa_owner, '.')
                self.assertEqual(self.resolve(self.negative('example.org.', rcode)), Answer((), 30))


if __name__ == '__main__':
    unittest.main()
