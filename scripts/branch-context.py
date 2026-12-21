"""Write a branch inventory and evidence based links without changing Git refs."""

import argparse
import csv
import subprocess
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote


SNAPSHOTS = {
    'audit/bouwer-001-context-20261221-160001': ('bouwer-001', 'feature/bouwer-001-20261208-183802'),
    'audit/sitebouwer-005-context-20261221-160002': ('sitebouwer-005', 'feature/sitebouwer-005-volledig-20261209-141500'),
    'audit/release-001-context-20261221-160003': ('release-001', '7c2a30e6195a'),
    'audit/release-001-context-20261221-160004': ('release-001', 'f4492379c4b2'),
    'audit/release-001-context-20261221-160005': ('release-001', '3c93de2d2791'),
    'audit/release-001-context-20261221-160006': ('release-001', 'dc5604dfcc60'),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', default='.')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()

    def git(*args, input_text=None):
        result = subprocess.run(
            ['git', '-c', 'core.quotepath=false', '-C', args_repo, *args],
            input=input_text, capture_output=True, text=True, encoding='utf-8',
        )
        if args[0] == 'merge-base' and result.returncode == 1:
            return ''
        result.check_returncode()
        return result.stdout

    args_repo = args.repo
    out = Path(args.output)
    (out / 'docs').mkdir(parents=True, exist_ok=True)
    remote = {}
    for line in git('ls-remote', '--heads', 'origin').splitlines():
        sha, ref = line.split('\t', 1)
        remote[ref.removeprefix('refs/heads/')] = sha
    local = {}
    for line in git('for-each-ref', '--format=%(objectname)%09%(refname:strip=2)', 'refs/heads').splitlines():
        sha, ref = line.split('\t', 1)
        local[ref] = sha
    main_sha = remote['voornaamst']
    refs = [('remote', name, sha) for name, sha in remote.items()]
    refs += [('local', name, sha) for name, sha in local.items() if remote.get(name) != sha]
    tips = set(sha for _, _, sha in refs)
    graph = {}
    for line in git('rev-list', '--parents', '--stdin', input_text='\n'.join(sorted(tips)) + '\n').splitlines():
        sha, *parents = line.split()
        graph[sha] = parents

    def ancestors(start):
        seen, pending = set(), [start]
        while pending:
            sha = pending.pop()
            if sha not in seen:
                seen.add(sha)
                pending.extend(graph.get(sha, ()))
        return seen

    main_ancestors = ancestors(main_sha)
    by_tip = defaultdict(list)
    for kind, name, sha in refs:
        by_tip[sha].append(f'{kind}:{name}')

    def nearest(start):
        seen = {start}
        queue = deque((p, 1) for p in graph.get(start, ()))
        found, distance = [], None
        while queue:
            sha, depth = queue.popleft()
            if distance is not None and depth > distance:
                break
            if sha in seen:
                continue
            seen.add(sha)
            if sha in by_tip:
                distance = depth
                found.extend(by_tip[sha])
            else:
                queue.extend((p, depth + 1) for p in graph.get(sha, ()))
        return sorted(set(found)), distance

    with (out / 'docs/branch-inventory.tsv').open('w', encoding='utf-8', newline='') as handle:
        writer = csv.writer(handle, delimiter='\t', lineterminator='\n')
        writer.writerow(['kind', 'branch', 'commit', 'ancestor_of_main', 'same_tip', 'nearest_ancestor_refs', 'distance'])
        for kind, name, sha in sorted(refs):
            parents, distance = nearest(sha)
            writer.writerow([kind, name, sha, str(sha in main_ancestors).lower(),
                             ' | '.join(sorted(by_tip[sha])), ' | '.join(parents), distance or ''])

    def link(name):
        return f'[{name}](https://github.com/Tarasevych/hub/tree/{quote(name, safe="/")})'

    def changed(base, tip):
        return set(filter(None, git('diff', '--no-renames', '--name-only', '-z', base, tip).split('\0')))

    lines = [
        '# Карта зв’язків гілок', '',
        'Знімок історії Git станом на ' + datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC') + '.', '',
        f'Основна гілка — `voornaamst` (`{main_sha}`). '
        'Повний перелік віддалених і локальних посилань містить [branch-inventory.tsv](branch-inventory.tsv).', '',
        'Історію робіт і запитів на злиття дивіться також у '
        '[хронології гілок](hub/ХРОНОЛОГІЯ-ГІЛОК.uk.md) та '
        '[реєстрі гілок і PR](hub/ГІЛКИ-ТА-ЗАПИТИ-НА-ЗЛИТТЯ.uk.md).', '',
        '## Як читати карту', '',
        '- `ancestor_of_main` показує, чи входить коміт до історії основної гілки. '
        'Збіг вмісту після перенесення комітів може потребувати окремої перевірки.',
        '- `same_tip` перелічує посилання на той самий коміт. '
        '`nearest_ancestor_refs` показує найближчі гілки, коміти яких є предками. '
        '`distance` — кількість переходів до батьківських комітів.',
        '- Позначка `local` означає локальне посилання, якого немає під такою самою назвою і SHA на GitHub. '
        'Посилання на віддалені гілки можуть змінюватися з часом.',
        '- Збіг шляхів нижче є підказкою для перегляду. Він не доводить однаковості реалізацій.', '',
        '## Збережені напрацювання', '',
        'Гілки зберігають окремі знімки. Два знімки робочих дерев містять відстежувані зміни, '
        'включно з видаленнями. Ігноровані локальні файли до них не входять.', '',
        'BOUWER-001 і SITEBOUWER-005 стосуються конструкторів сторінок за назвами задач. '
        'Перед об’єднанням перевірте реалізації обох знімків і межі компонентів.', '',
        'На комп’ютері власника додаткова історія збережена в `refs/preserve/branch-context-001/*`. '
        'Ці посилання локальні. Перед їх публікацією потрібно окремо перевірити, '
        'чи не містить стара історія даних, раніше вилучених із публічного репозиторію.', '',
    ]
    for name, (topic, original) in SNAPSHOTS.items():
        sha = local.get(name, remote.get(name))
        if sha is None:
            continue
        source_sha = git('rev-parse', f'{sha}^1').strip() if topic != 'release-001' else sha
        lines += [f'### {topic} · `{sha[:12]}`', '',
                  f'Знімок — {link(name)}. Джерело — `{original}`, '
                  f'[коміт](https://github.com/Tarasevych/hub/commit/{source_sha}).', '']
        focus = None
        if topic != 'release-001':
            work_paths = changed(source_sha, sha)
            parent = git('rev-parse', f'{source_sha}^1').strip()
            focus = work_paths | changed(parent, source_sha)
            lines += ['Файли незакоміченої роботи у знімку', '']
            lines += [f'- `{path}`' for path in sorted(work_paths)]
            lines += ['']
        pattern = 'release-001' if topic == 'release-001' else 'bouwer'
        candidates = [('voornaamst', main_sha)] + [(n, s) for n, s in remote.items() if pattern in n.lower()]
        candidates += [(n, local[n]) for n in SNAPSHOTS if pattern in n.lower() and n not in remote and n in local]
        evidence, general_only = [], []
        for candidate, target in candidates:
            if candidate == name:
                continue
            common = git('merge-base', sha, target).strip()
            if not common:
                if candidate == 'voornaamst':
                    evidence.append((candidate, 'спільного предка в доступній історії не знайдено', []))
                continue
            if common == sha:
                evidence.append((candidate, 'знімок є предком цієї гілки', []))
                continue
            if common == target:
                evidence.append((candidate, 'ця гілка є предком знімка', []))
                continue
            overlap = changed(common, sha) & changed(common, target)
            if focus is not None:
                overlap &= focus
                general = {p for p in overlap if p.startswith('migrations/') or '.generated.' in p
                           or p in ('backend/index.ts', 'server/start.ts')}
                if overlap and overlap == general:
                    general_only.append(candidate)
                    continue
            overlap = sorted(overlap, key=lambda p: ('bouwer' not in p.lower(), p))
            if overlap:
                evidence.append((candidate, f'спільно змінених шляхів від бази — {len(overlap)}', overlap[:3]))
        if not evidence:
            lines += ['Серед тематичних гілок прямих зв’язків предків або збігів поза загальними файлами не знайдено.', '']
        else:
            for candidate, description, paths in evidence:
                examples = ', '.join(f'`{p}`' for p in paths)
                lines.append(f'- {link(candidate)} — {description}.' + (f' Приклади — {examples}.' if examples else ''))
            lines.append('')
        if general_only:
            lines += ['Лише загальні файли збігаються з цими гілками. Перевірте зв’язок вручну. ' +
                      ', '.join(link(candidate) for candidate in general_only) + '.', '']
    lines += [
        '## Порядок роботи агентів', '',
        'Перед перенесенням змін знайдіть задачу й пов’язані гілки в карті. '
        'Звірте актуальні SHA, історію та зміст змін. '
        'Якщо реалізації перекриваються, створіть окрему робочу гілку від погодженої основи, '
        'зафіксуйте джерела комітів і розв’яжіть конфлікти явно. '
        'Зберігайте початкові гілки та їхні коміти. '
        'Не зливайте зміни в основну гілку автоматично.', '',
        'Для оновлення карти після отримання актуальних посилань виконайте '
        '`python scripts/branch-context.py --repo . --output .` у робочій гілці.', '',
    ]
    translations = {
        '# Карта зв’язків гілок': '# Overzicht van takrelaties',
        'Знімок історії Git станом на ': 'Momentopname van de Git-geschiedenis op ',
        'Основна гілка — ': 'De hoofdbranch is ',
        'Повний перелік віддалених і локальних посилань містить ': 'Alle externe en lokale verwijzingen staan in ',
        'Історію робіт і запитів на злиття дивіться також у ': 'Zie voor de geschiedenis van werkzaamheden en samenvoegverzoeken ook ',
        '[хронології гілок](hub/ХРОНОЛОГІЯ-ГІЛОК.uk.md)': '[de chroniek van takken](hub/KRONIEK-TAKKEN.nl.md)',
        '[реєстрі гілок і PR](hub/ГІЛКИ-ТА-ЗАПИТИ-НА-ЗЛИТТЯ.uk.md)': '[het register van takken en PR’s](hub/TAKKEN-EN-SAMENVOEGVERZOEKEN.nl.md)',
        ' та [het register': ' en [het register',
        '## Як читати карту': '## Het overzicht lezen',
        ' показує, чи входить коміт до історії основної гілки.': ' geeft aan of de commit in de geschiedenis van de hoofdbranch zit.',
        'Збіг вмісту після перенесення комітів може потребувати окремої перевірки.': 'Na het overzetten van commits kan een aparte inhoudelijke vergelijking nodig zijn.',
        ' перелічує посилання на той самий коміт.': ' vermeldt verwijzingen naar dezelfde commit.',
        ' показує найближчі гілки, коміти яких є предками.': ' toont de dichtstbijzijnde takken waarvan de commits voorouders zijn.',
        ' — кількість переходів до батьківських комітів.': ' is het aantal stappen naar oudercommits.',
        '- Позначка `local` означає локальне посилання, якого немає під такою самою назвою і SHA на GitHub.': '- `local` is een lokale verwijzing die op GitHub niet met dezelfde naam en SHA bestaat.',
        'Посилання на віддалені гілки можуть змінюватися з часом.': 'Verwijzingen naar externe takken kunnen later veranderen.',
        '- Збіг шляхів нижче є підказкою для перегляду. Він не доводить однаковості реалізацій.': '- Overlap van bestandspaden helpt bij de beoordeling. Deze bewijst geen gelijke implementatie.',
        '## Збережені напрацювання': '## Bewaarde werkzaamheden',
        'Гілки зберігають окремі знімки. Два знімки робочих дерев містять відстежувані зміни, включно з видаленнями.': 'De takken bewaren afzonderlijke momentopnamen. Twee werkboommomentopnamen bevatten gevolgde wijzigingen, inclusief verwijderingen.',
        'Ігноровані локальні файли до них не входять.': 'Genegeerde lokale bestanden zijn niet opgenomen.',
        'BOUWER-001 і SITEBOUWER-005 стосуються конструкторів сторінок за назвами задач. Перед об’єднанням перевірте реалізації обох знімків і межі компонентів.': 'De taaknamen BOUWER-001 en SITEBOUWER-005 verwijzen naar paginabouwers. Bekijk beide implementaties en de grenzen van de componenten vóór samenvoeging.',
        'Файли незакоміченої роботи у знімку': 'Bestanden van het niet gecommitte werk in de momentopname',
        'Лише загальні файли збігаються з цими гілками. Перевірте зв’язок вручну.': 'Alleen algemene bestanden overlappen met deze takken. Controleer het verband handmatig.',
        'На комп’ютері власника додаткова історія збережена в ': 'Op de computer van de eigenaar staat aanvullende geschiedenis in ',
        'Ці посилання локальні. Перед їх публікацією потрібно окремо перевірити, чи не містить стара історія даних, раніше вилучених із публічного репозиторію.': 'Deze verwijzingen zijn lokaal. Controleer vóór publicatie afzonderlijk of de oude geschiedenis gegevens bevat die eerder uit het openbare repository zijn verwijderd.',
        'Знімок — ': 'Momentopname — ', 'Джерело — ': 'Bron — ', '[коміт]': '[commit]',
        'спільного предка в доступній історії не знайдено': 'geen gemeenschappelijke voorouder gevonden in de beschikbare geschiedenis',
        'знімок є предком цієї гілки': 'de momentopname is een voorouder van deze tak',
        'ця гілка є предком знімка': 'deze tak is een voorouder van de momentopname',
        'спільно змінених шляхів від бази — ': 'aantal paden dat in beide sinds de basis is gewijzigd — ',
        ' Приклади — ': ' Voorbeelden — ',
        'Серед тематичних гілок прямих зв’язків предків або збігів поза загальними файлами не знайдено.': 'Bij de verwante takken zijn geen directe voorouderrelaties of overlappende paden buiten de algemene bestanden gevonden.',
        '## Порядок роботи агентів': '## Werkwijze voor agenten',
        'Перед перенесенням змін знайдіть задачу й пов’язані гілки в карті. Звірте актуальні SHA, історію та зміст змін.': 'Zoek vóór het overzetten de taak en verwante takken in het overzicht. Vergelijk de actuele SHA’s, geschiedenis en inhoud.',
        'Якщо реалізації перекриваються, створіть окрему робочу гілку від погодженої основи, зафіксуйте джерела комітів і розв’яжіть конфлікти явно.': 'Maak bij overlappende implementaties een aparte werktak vanaf de afgesproken basis, leg de broncommits vast en los conflicten expliciet op.',
        'Зберігайте початкові гілки та їхні коміти. Не зливайте зміни в основну гілку автоматично.': 'Bewaar de oorspronkelijke takken en commits. Voeg wijzigingen niet automatisch samen met de hoofdbranch.',
        'Для оновлення карти після отримання актуальних посилань виконайте ': 'Voer na het ophalen van de actuele verwijzingen voor een nieuw overzicht ',
        ' у робочій гілці.': ' uit in een werktak.',
    }
    uk = '\n'.join(lines)
    nl = uk
    for source, target in sorted(translations.items(), key=lambda item: -len(item[0])):
        nl = nl.replace(source, target)
    (out / 'docs/branch-context.uk.md').write_text(
        '> [Nederlands](branch-context.nl.md) · **Українська**\n\n' + uk, encoding='utf-8')
    (out / 'docs/branch-context.nl.md').write_text(
        '> **Nederlands** · [Українська](branch-context.uk.md)\n\n' + nl, encoding='utf-8')
    print(f'Wrote inventory for {len(remote)} remote branches and {len(refs) - len(remote)} local references')


if __name__ == '__main__':
    main()
