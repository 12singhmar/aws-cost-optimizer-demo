import { useEffect, useState } from 'react'
import { api, money } from '../api.js'

const NEW_SERVER = { instance_type: 't3.micro', count: 1, hours_per_day: 24, days_per_week: 7, disk_gb: 8, disk_type: 'gp3', public_ip: true }

const PRESETS = [
  { name: 'College website', servers: [{ ...NEW_SERVER }], nat_gateways: 0, load_balancers: 0 },
  { name: 'Weekday dev box', servers: [{ ...NEW_SERVER, instance_type: 't3.medium', hours_per_day: 10, days_per_week: 5, disk_gb: 30 }], nat_gateways: 0, load_balancers: 0 },
  { name: 'Small app with load balancer', servers: [{ ...NEW_SERVER, instance_type: 't3.small', count: 2, disk_gb: 20 }], nat_gateways: 0, load_balancers: 1 },
  { name: 'Private network (NAT)', servers: [{ ...NEW_SERVER, instance_type: 't3.small', public_ip: false, disk_gb: 20 }], nat_gateways: 1, load_balancers: 0 },
]
const SEG_COLORS = ['#0b6e4f', '#2563eb', '#c2410c', '#a16207', '#0e7490', '#334155', '#22a079', '#7c8591']

export default function Checker({ regions }) {
  const [setup, setSetup] = useState({ region: 'ap-south-1', servers: [NEW_SERVER], nat_gateways: 0, load_balancers: 0, credits_usd: 100 })
  const [types, setTypes] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.instanceTypes(setup.region).then(setTypes).catch(() => setTypes([]))
  }, [setup.region])

  // work out the cost again a moment after the user stops typing
  useEffect(() => {
    const timer = setTimeout(() => {
      api.estimate(setup).then((r) => { setResult(r); setError(null) }).catch((e) => setError(e.message))
    }, 300)
    return () => clearTimeout(timer)
  }, [setup])

  function setField(key, value) {
    setSetup({ ...setup, [key]: value })
  }

  function setServer(index, key, value) {
    const servers = setup.servers.map((s, i) => (i === index ? { ...s, [key]: value } : s))
    setSetup({ ...setup, servers })
  }

  function number(e, min, max) {
    const n = e.target.value === '' ? min : Number(e.target.value)
    return Math.min(max, Math.max(min, n))
  }

  return (
    <>
      <h1>Cost checker</h1>
      <p className="muted">Monthly cost of a setup from the AWS price list. No account needed.</p>

      <div className="presets">
        <span className="muted small">Try a setup:</span>
        {PRESETS.map((p) => (
          <button key={p.name} className="chip" onClick={() => setSetup({ ...setup, servers: p.servers, nat_gateways: p.nat_gateways, load_balancers: p.load_balancers })}>{p.name}</button>
        ))}
      </div>

      <div className="checker calc">
        <div>
          <label>Region{' '}
            <select value={setup.region} onChange={(e) => setField('region', e.target.value)}>
              {regions.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <label>Free credits ($){' '}
            <input type="number" value={setup.credits_usd} onChange={(e) => setField('credits_usd', number(e, 0, 100000))} />
          </label>

          <datalist id="types">
            {types.map((t) => <option key={t.type} value={t.type}>{t.vcpu} vCPU, {t.memory_gib} GiB</option>)}
          </datalist>

          {setup.servers.map((s, i) => (
            <div className="server" key={i}>
              <b>Server {i + 1}</b>
              {setup.servers.length > 1 && (
                <button className="small" onClick={() => setField('servers', setup.servers.filter((_, j) => j !== i))}> Remove</button>
              )}
              <table>
                <tbody>
                  <tr><td>Instance type</td><td><input list="types" value={s.instance_type} onChange={(e) => setServer(i, 'instance_type', e.target.value.trim())} /></td></tr>
                  <tr><td>How many</td><td><input type="number" value={s.count} onChange={(e) => setServer(i, 'count', number(e, 1, 100))} /></td></tr>
                  <tr><td>Hours a day</td><td className="slide"><input type="range" min="1" max="24" value={s.hours_per_day} onChange={(e) => setServer(i, 'hours_per_day', number(e, 1, 24))} /><b>{s.hours_per_day} h</b></td></tr>
                  <tr><td>Days a week</td><td className="slide"><input type="range" min="1" max="7" value={s.days_per_week} onChange={(e) => setServer(i, 'days_per_week', number(e, 1, 7))} /><b>{s.days_per_week} d</b></td></tr>
                  <tr><td>Disk (GB)</td><td><input type="number" value={s.disk_gb} onChange={(e) => setServer(i, 'disk_gb', number(e, 0, 16000))} />{' '}
                    <select value={s.disk_type} onChange={(e) => setServer(i, 'disk_type', e.target.value)}><option>gp3</option><option>gp2</option></select></td></tr>
                  <tr><td>Public IP</td><td><input type="checkbox" checked={s.public_ip} onChange={(e) => setServer(i, 'public_ip', e.target.checked)} /></td></tr>
                </tbody>
              </table>
            </div>
          ))}
          <button onClick={() => setField('servers', [...setup.servers, NEW_SERVER])}>Add server</button>

          <label>NAT gateways{' '}
            <input type="number" value={setup.nat_gateways} onChange={(e) => setField('nat_gateways', number(e, 0, 20))} />
          </label>
          <label>Load balancers{' '}
            <input type="number" value={setup.load_balancers} onChange={(e) => setField('load_balancers', number(e, 0, 20))} />
          </label>
        </div>

        <div>
          {error && <p className="error">{error}</p>}
          {result && (
            <>
              <div className="hero calc-hero">
                <div className="hero-main">
                  <span className="hero-label">This setup costs every month</span>
                  <b className="hero-waste calc-total">{money(result.monthly_total)}</b>
                  <div className="meter"><i style={{ width: `${result.credits_last_days === null ? 100 : Math.min(100, (result.credits_last_days / 365) * 100)}%` }} /></div>
                  <span className="hero-sub">{money(result.credits_usd)} of credits lasts{' '}
                    <b>{result.credits_last_days === null ? 'forever' : `${result.credits_last_days} days`}</b>
                    {result.credits_last_days !== null && <> &middot; about {(result.credits_last_days / 30).toFixed(1)} months</>}</span>
                </div>
                <div className="hero-side">
                  <div><span className="hero-label">Per day</span><b>{money(result.per_day)}</b></div>
                  <div><span className="hero-label">Per year</span><b>{money(result.monthly_total * 12)}</b></div>
                </div>
              </div>

              <h2>Breakdown</h2>
              <div className="stack">
                {result.lines.map((l, k) => (
                  <i key={l.item} title={`${l.item}: ${money(l.monthly)}`}
                    style={{ width: `${result.monthly_total ? (l.monthly / result.monthly_total) * 100 : 0}%`, background: SEG_COLORS[k % SEG_COLORS.length] }} />
                ))}
              </div>
              <div className="stack-legend">
                {result.lines.map((l, k) => (
                  <span key={l.item}><i style={{ background: SEG_COLORS[k % SEG_COLORS.length] }} />{l.item}</span>
                ))}
              </div>
              <table>
                <thead><tr><th>Item</th><th>Calculation</th><th className="num">Per month</th></tr></thead>
                <tbody>
                  {result.lines.map((l) => (
                    <tr key={l.item}><td>{l.item}</td><td className="small">{l.math}</td><td className="num">{money(l.monthly)}</td></tr>
                  ))}
                  <tr className="total"><td>Total</td><td /><td className="num">{money(result.monthly_total)}</td></tr>
                </tbody>
              </table>

              {result.tips.length > 0 && (
                <>
                  <h2>Ways to pay less</h2>
                  <table className="tips">
                    <tbody>
                      {result.tips.map((t) => (
                        <tr key={t.tip}><td>{t.tip}</td><td className="num green">-{money(t.saving)}/month</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              <h2>Same setup in other regions</h2>
              <div className="regions">
                {result.regions.map((r, i) => {
                  const max = Math.max(...result.regions.map((x) => x.monthly), 1)
                  return (
                    <div className={`region-row ${r.region === setup.region ? 'picked' : ''}`} key={r.region} style={{ animationDelay: `${i * 40}ms` }}
                      onClick={() => setField('region', r.region)} title="Click to use this region">
                      <span className="region-name">{r.region}{i === 0 && <em className="cheapest">cheapest</em>}</span>
                      <span className="bar"><i style={{ width: `${(r.monthly / max) * 100}%` }} /></span>
                      <span className="region-cost">{money(r.monthly)}</span>
                    </div>
                  )
                })}
              </div>
              <p className="muted small">AWS price list {result.price_list_version}. Linux, 730 hours a month.</p>
            </>
          )}
        </div>
      </div>
    </>
  )
}
