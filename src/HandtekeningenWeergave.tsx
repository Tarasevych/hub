/**
 * E2 (2026-12-06) · Сторінка «Підписи» для ключів підпису агентів і людей.
 * Показується лише за прапорцем agent-handtekening-v1 (типово вимкнений).
 * Зараз: список зареєстрованих ключів, кнопка «Запросити агента» (одноразовий код).
 * Далі: підключення до бекенду, підпис внесків, перевірка SSHSIG.
 */
import React, { useEffect, useState } from 'react';

interface Ondertekenaar {
  id: string;
  soort: 'mens' | 'agent';
  naam: string;
  platform?: string;
  vingerafdruk: string;
  staat: 'actief' | 'ingetrokken' | 'vervangen';
  aangemaakt: string;
}

export function HandtekeningenWeergave() {
  const [sleutels, setSleutels] = useState<Ondertekenaar[]>([]);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState<string | null>(null);

  useEffect(() => {
    // TODO: GET /api/ondertekenaars (за прапорцем)
    setTimeout(() => {
      setSleutels([]);
      setLaden(false);
    }, 300);
  }, []);

  const uitnodigen = () => {
    // TODO: POST /api/ondertekenaars/uitnodiging → одноразовий код 10 хв
    alert('Запрошення агента (одноразовий код) — буде реалізовано в наступному кроці');
  };

  if (laden) return <div>Завантаження ключів підпису…</div>;
  if (fout) return <div className="fout">{fout}</div>;

  return (
    <section className="handtekeningen">
      <h2>Підписи агентів і людей</h2>
      <p>Кожен агент і людина мають власний ключ підпису (SSH ed25519). Приватна частина нікуди не передається.</p>
      <button type="button" onClick={uitnodigen}>Запросити агента</button>
      {sleutels.length === 0 ? (
        <p>Ще немає зареєстрованих ключів підпису.</p>
      ) : (
        <ul>
          {sleutels.map((s) => (
            <li key={s.id}>
              <strong>{s.naam}</strong> ({s.soort}) — {s.vingerafdruk.slice(0, 16)}… 
              <span className={`staat-${s.staat}`}>{s.staat}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="opmerking">Функція вимкнена за замовчуванням. Увімкніть прапорець <code>agent-handtekening-v1</code> у технічному профілі, щоб побачити цю сторінку.</p>
    </section>
  );
}
