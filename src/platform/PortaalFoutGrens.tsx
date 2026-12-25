// SNELHEID-001 — ізольований запобіжник помилок рендерингу для допоміжних порталів і смуг (Δ = 0px у закритому стані).
// Гарантує, що жоден збій у фоновому чи допоміжному віджеті ніколи не демонтує кореневий #root у порожній білий екран.
import { Component, type ErrorInfo, type ReactNode } from 'react';

type PortaalFoutGrensProps = {
  naam: string;
  actief?: boolean;
  onHerstel?: () => void;
  children: ReactNode;
};

type PortaalFoutGrensStaat = {
  heeftFout: boolean;
};

export class PortaalFoutGrens extends Component<PortaalFoutGrensProps, PortaalFoutGrensStaat> {
  state: PortaalFoutGrensStaat = { heeftFout: false };

  static getDerivedStateFromError(): PortaalFoutGrensStaat {
    return { heeftFout: true };
  }

  componentDidCatch(fout: Error, info: ErrorInfo): void {
    try {
      console.error(`[PortaalFoutGrens:${this.props.naam}]`, fout?.message || fout, info?.componentStack || '');
    } catch {
      /* без вторинних збоїв */
    }
  }

  componentDidUpdate(prevProps: PortaalFoutGrensProps): void {
    if (this.state.heeftFout && !prevProps.actief && this.props.actief) {
      this.setState({ heeftFout: false });
    }
  }

  render(): ReactNode {
    if (this.state.heeftFout) {
      // Дотримуємось інваріанта Δ = 0px: фонова або закрита панель не займає жодного пікселя й не зсуває верстку.
      return null;
    }
    return this.props.children;
  }
}

export default PortaalFoutGrens;
