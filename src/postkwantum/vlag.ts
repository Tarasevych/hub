// PQC-001: публічна перевірка прапорця postkwantum-schild-v1 через /api/ofrep (збирається client.ts в один запит).
// Publieke controle van functievlag postkwantum-schild-v1 zonder admin/tech-bundelafhankelijkheid.
import { useEffect, useState } from 'react';
import { api } from '../platform/client';
import { POSTKWANTUM_SCHILD_VLAG } from '../../shared/postkwantum-beveiliging-model';

export async function leesPostkwantumVlag(): Promise<boolean> {
  try {
    const r = await api.post(`/api/ofrep/v1/evaluate/flags/${POSTKWANTUM_SCHILD_VLAG}`, {});
    const data = r.data as { value?: boolean } | undefined;
    return data?.value === true;
  } catch {
    return false;
  }
}

export function usePostkwantumVlag(): boolean {
  const [aan, setAan] = useState(false);
  useEffect(() => {
    let levend = true;
    void leesPostkwantumVlag().then((v) => {
      if (levend) setAan(v);
    });
    return () => {
      levend = false;
    };
  }, []);
  return aan;
}
