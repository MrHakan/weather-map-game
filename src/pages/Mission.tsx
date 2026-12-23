import { useMemo, useState } from 'react';
import type { MissionId } from '../game/store';
import { useStore } from '../game/store';
import type { Role } from '../game/roles';
import { randomSeed } from '../sim/rng';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { go } from '../ui/router';
import { Backdrop } from './Backdrop';
import { Voyage } from './Voyage';
import { Flight } from './Flight';
import { Forecast } from './Forecast';

const ORDER: MissionId[] = ['voyage', 'flight', 'forecast'];
const ICON: Record<MissionId, string> = { voyage: 'ship', flight: 'plane', forecast: 'town' };
const FOR: Record<Role, MissionId> = { mariner: 'voyage', pilot: 'flight', public: 'forecast' };

export default function Mission({ id, seedText }: { id?: string; seedText?: string }) {
  const t = useT();
  const role = useStore((s) => s.role) ?? 'public';
  const best = useStore((s) => s.missions);
  const [num, setNum] = useState('');
  const order = useMemo(() => [FOR[role], ...ORDER.filter((m) => m !== FOR[role])], [role]);
  const seed = Number(seedText);
  const valid = Number.isInteger(seed) && seed > 0 && seed < 1e9;

  if (ORDER.includes(id as MissionId) && valid) {
    const again = () => go('mission', id!, randomSeed());
    const key = `${id}-${seed}`;
    if (id === 'voyage') return <Voyage key={key} seed={seed} onNew={again} />;
    if (id === 'flight') return <Flight key={key} seed={seed} onNew={again} />;
    return <Forecast key={key} seed={seed} onNew={again} />;
  }

  return (
    <Backdrop seed={23} tag={t('mission.title')}>
      <p>{t('mission.lead')}</p>
      <ul className="lessons">
        {order.map((m) => (
          <li key={m}>
            <button type="button" onClick={() => go('mission', m, Number(num) > 0 ? Math.floor(Number(num)) : randomSeed())} data-testid={`mission-${m}`}>
              <Icon name={ICON[m]} size={30} />
              <span>
                <b>{t(`${m}.title`)}</b>
                <small>{t(`${m}.short`)}</small>
                {best[m] && <small>{t('mission.best', { n: best[m].best })}</small>}
              </span>
              <Icon name="next" />
            </button>
          </li>
        ))}
      </ul>
      <label className="field">
        <span>{t('mission.number')}</span>
        <input inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder={t('mission.any')} data-testid="seed" />
      </label>
      <p className="small">{t('mission.numberHint')}</p>
    </Backdrop>
  );
}
