// Ізольований запобіжник відмальовування робочого полотна для всіх 11 розділів (ONTWERP-001).
// Зберігає шапку, бічне меню, перемикач профілю та центр сповіщень живими навіть при збої окремої вкладки чи застарілому фрагменті після оновлення.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { leesActiefUitrolFeit } from './uitrol-feit';
import { isBundelFout } from '../tech/tech-bundel';

declare const __MR_BOUW_VERSIE__: string;

type WerkruimteFoutGrensProps = {
  naam: string;
  sleutel?: string;
  lang?: 'uk' | 'nl';
  children: ReactNode;
};

type WerkruimteFoutGrensStaat = {
  fout: string;
  updateReden: boolean;
};

export class WerkruimteFoutGrens extends Component<WerkruimteFoutGrensProps, WerkruimteFoutGrensStaat> {
  state: WerkruimteFoutGrensStaat = { fout: '', updateReden: false };

  static getDerivedStateFromError(e: unknown): Partial<WerkruimteFoutGrensStaat> {
    return { fout: String((e as Error)?.message || e || 'WEERGAVE_FOUT') };
  }

  componentDidCatch(fout: Error, info: ErrorInfo): void {
    try {
      console.error(`[WerkruimteFoutGrens:${this.props.naam}]`, fout?.message || fout, info?.componentStack || '');
    } catch {
      /* без вторинних збоїв */
    }
    const bericht = String(fout?.message || fout || '');
    if (!isBundelFout(bericht)) return;
    if (leesActiefUitrolFeit()?.actief) {
      this.setState({ updateReden: true });
      return;
    }
    const ingebouwd = typeof __MR_BOUW_VERSIE__ === 'string' ? __MR_BOUW_VERSIE__ : '';
    if (ingebouwd && typeof fetch === 'function') {
      void fetch('/api/version', { cache: 'no-store', credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { versie?: string } | null) => {
          if (d?.versie && d.versie !== ingebouwd) this.setState({ updateReden: true });
        })
        .catch(() => {
          this.setState({ updateReden: true });
        });
    }
  }

  componentDidUpdate(prevProps: WerkruimteFoutGrensProps): void {
    if (this.state.fout && prevProps.sleutel !== this.props.sleutel) {
      this.setState({ fout: '', updateReden: false });
    }
  }

  render(): ReactNode {
    if (!this.state.fout) return this.props.children;
    const uk = (this.props.lang || (typeof document !== 'undefined' && document.documentElement.lang === 'nl' ? 'nl' : 'uk')) === 'uk';
    const bundel = isBundelFout(this.state.fout) || this.state.updateReden;
    return (
      <section className='tech-poort' role='alert' data-werkruimte-fout={bundel ? 'bundel' : 'weergave'}>
        <h2>
          {bundel
            ? uk
              ? 'Інтерфейс розділу щойно оновлено'
              : ' Dit onderdeel is zojuist bijgewerkt'.trim()
            : uk
              ? 'Не вдалося відобразити цей розділ'
              : 'Dit onderdeel kon niet worden weergegeven'}
        </h2>
        <p>
          {bundel
            ? uk
              ? 'На сервері встановлено новішу версію файлів інтерфейсу. Натисніть «Оновити сторінку», щоб завантажити актуальні модулі без втрати входу.'
              : 'Op de server staat een nieuwere versie van de interfacebestanden. Kies «Pagina vernieuwen» om de actuele onderdelen te laden zonder uw sessie te verliezen.'
            : uk
              ? 'Під час відкриття вкладки виникла неочікувана помилка відображення. Меню та обліковий запис працюють — спробуйте відкрити вкладку ще раз або оновіть сторінку.'
              : 'Bij het openen van dit tabblad trad een onverwachte weergavefout op. Het menu en uw account werken gewoon — probeer het opnieuw of vernieuw de pagina.'}
        </p>
        <div className='tech-poort-knoppen'>
          {!bundel && (
            <button
              type='button'
              onClick={() => this.setState({ fout: '', updateReden: false })}
            >
              {uk ? 'Спробувати знову' : 'Opnieuw proberen'}
            </button>
          )}
          <button type='button' className='is-hoofd' onClick={() => location.reload()}>
            {uk ? 'Оновити сторінку' : 'Pagina vernieuwen'}
          </button>
        </div>
      </section>
    );
  }
}

export default WerkruimteFoutGrens;
