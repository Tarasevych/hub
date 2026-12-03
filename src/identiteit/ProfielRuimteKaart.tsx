// IDENTITEIT-015 / IDENTITEIT-016: перемикання та огляд ізоляції робочого контуру облікового запису.
// Тумблер використовує RuimteWissel (права перевіряє сервер); без увімкненого прапорця показує точну передумову.
import { lazy, Suspense, useEffect } from 'react';
import { ShieldCheck, UserCheck } from 'lucide-react';
import { useRuimtesV2 } from '../tech/ruimtes/ruimtes-vlag';
import { startRuimtes, useRuimtes } from '../tech/ruimtes/ruimtes-opslag';

const RuimteWissel = lazy(() => import('../tech/ruimtes/RuimteWissel'));

export function ProfielRuimteKaart({ lang }: { lang: 'uk' | 'nl' }) {
  const v2 = useRuimtesV2();
  useEffect(() => { if (v2) startRuimtes(); }, [v2]);
  const r = useRuimtes();
  const uk = lang === 'uk';

  let hoofdInhoud;
  if (!v2 || (r.status && !r.status.aan)) {
    hoofdInhoud = (
      <p className='ia-ruimte-noot' data-profiel-ruimte='uit'>
        {uk
          ? 'Перемикання «Звичайний / Технічний простір» на сайті вимкнене. Його вмикає власник сайту: технічний профіль → «Перемикачі функцій» → «Два простори одного облікового запису (нова версія)» (tech-ruimtes-v2). До того ви завжди у звичайному просторі.'
          : 'Wisselen tussen gewone en technische ruimte staat uit op de site. De eigenaar zet het aan: technisch profiel → «Functieschakelaars» → «Twee ruimtes van één account (nieuwe versie)» (tech-ruimtes-v2). Tot dan bent u altijd in de gewone ruimte.'}
      </p>
    );
  } else if (!r.geladen) {
    hoofdInhoud = (
      <p className='ia-ruimte-noot' role='status' data-profiel-ruimte='laden'>
        {uk ? 'Перевіряю стан простору…' : 'Stand van de ruimte controleren…'}
      </p>
    );
  } else if (!r.status) {
    hoofdInhoud = (
      <p className='ia-ruimte-noot' data-profiel-ruimte='geen'>
        {uk
          ? 'Стан простору зараз недоступний: потрібен схвалений вхід у цьому оглядачі. Оновіть сторінку після входу.'
          : 'De stand van de ruimte is nu niet beschikbaar: een goedgekeurde aanmelding in deze browser is nodig. Vernieuw de pagina na het aanmelden.'}
      </p>
    );
  } else {
    hoofdInhoud = (
      <div className='ia-ruimte-schakelaar' data-profiel-ruimte='aan'>
        <Suspense fallback={null}>
          <RuimteWissel taal={lang} />
        </Suspense>
      </div>
    );
  }

  return (
    <div className='ia-ruimte-overzicht'>
      {hoofdInhoud}
      <div className='ia-ruimte-kenmerken'>
        <article className='ia-ruimte-tegel'>
          <span className='ia-ruimte-tegel-icoon' aria-hidden='true'><UserCheck /></span>
          <div>
            <strong>{uk ? 'Особистий контур (типово)' : 'Persoonlijke ruimte (standaard)'}</strong>
            <small>
              {uk
                ? 'Щоденна робота з поштою, файлами, нотатками, календарем і власними блоками без адміністративних панелей.'
                : 'Dagelijks werken met e-mail, bestanden, notities, agenda en eigen blokken zonder beheerpanelen.'}
            </small>
          </div>
        </article>
        <article className='ia-ruimte-tegel'>
          <span className='ia-ruimte-tegel-icoon' aria-hidden='true'><ShieldCheck /></span>
          <div>
            <strong>{uk ? 'Ізольований технічний контур' : 'Geïsoleerde technische ruimte'}</strong>
            <small>
              {uk
                ? 'Вмикається окремо лише для поточної вкладки й облікового запису після додаткового підтвердження ключа доступу.'
                : 'Wordt afzonderlijk per tabblad en account geactiveerd na extra bevestiging met uw toegangssleutel.'}
            </small>
          </div>
        </article>
      </div>
    </div>
  );
}

