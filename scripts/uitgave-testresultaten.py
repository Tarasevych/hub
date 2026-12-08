#!/usr/bin/env python3
"""Проганяє набори випробувань і пише TESTRESULTATEN.json (формат v2). Gebruik: uitgave-testresultaten.py <uitvoerbestand> [regex]."""
import subprocess, glob, re, json, os, sys
uit = sys.argv[1]
filt = sys.argv[2] if len(sys.argv) > 2 else r'extensie|uitrol|orch-|trace-001|agenten-hash|tech-|ruimte-toegang|bijdrage'
suites = sorted({os.path.basename(f)[:-8] for f in glob.glob('tests/eenheid/*.test.ts') if re.search(filt, f)})
ok = bad = 0
falend = []
for s in suites:
    p = subprocess.run(['node', 'scripts/eenheidstests.mjs', s], capture_output=True, text=True, timeout=300)
    m = re.findall(r'(\d+)/(\d+) geslaagd', p.stdout + p.stderr)
    if m:
        a, b = map(int, m[-1]); ok += a; bad += b - a
        if a != b: falend.append({'bestand': s, 'aantal': b - a, 'ookOpBasis': None, 'reden': 'збій перевірки'})
    else:
        bad += 1; falend.append({'bestand': s, 'aantal': 1, 'ookOpBasis': None, 'reden': 'не запустилась (середовище)'})
json.dump({'formaat': 2, 'geslaagd': ok, 'mislukt': bad, 'samenvatting': f'{len(suites)} наборів', 'falend': falend, 'basis': None}, open(uit, 'w'), ensure_ascii=False)
print(len(suites), ok, bad)
