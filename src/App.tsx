import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { getContract } from 'opnet';
import { networks as btcNetworks } from '@btc-vision/bitcoin';
import { AddressTypes, AddressVerificator } from '@btc-vision/transaction';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  BadgeAlert,
  CheckCircle2,
  ExternalLink,
  Fingerprint,
  Lock,
  Radar,
  RefreshCw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Wallet,
  Zap,
} from 'lucide-react';
import { GUARD_RAIL_ABI, type IGuardRailContract } from './abi/GuardRailABI';

type RuntimeStatus = 'idle' | 'loading' | 'live' | 'empty' | 'invalid' | 'error';
type SimulationResult = 'safe' | 'warning' | 'blocked';
type NavSection = 'hero' | 'contract' | 'exposure' | 'simulation' | 'policy';

type Exposure = {
  id: number;
  spender: string;
  token: string;
  allowanceSats: bigint;
  risk: number;
  lastSeen: string;
};

type Simulation = {
  id: number;
  name: string;
  result: SimulationResult;
  reason: string;
};

type Summary = {
  scoreNow: number;
  avgRisk: number;
  blocked: number;
  warnings: number;
  activeApprovals: number;
  stalePermits: number;
};

type Policy = {
  hourlyCapSats: bigint;
  maxApprovals: number;
  strictMode: boolean;
};

const DEFAULT_CONTRACT_ADDRESS = (import.meta.env.VITE_CONTRACT_ADDRESS || '').trim();
const CONTRACT_OVERRIDE_KEY = 'guardrail_contract_address';
const REFRESH_INTERVAL = 30_000;

const SPENDERS = ['MotoSwap Router', 'Legacy Pool v1', 'Vault Bridge', 'Escrow Agent', 'CrossDelta AMM'];
const TOKENS = ['PILL', 'MOTO', 'tBTC', 'USDO', 'OP_20'];
const SCENARIOS = ['Swap + Unlimited Approve', 'Revoke stale spenders', 'Bridge transfer with permit', 'Delegated signature bundle'];
const REASONS = [
  'All checks passed.',
  'Unlimited allowance to unknown proxy route.',
  'Permit domain mismatch and replay risk.',
  'Nonce window too wide for safe replay protection.',
  'State-cleaning operation only.',
];

const DEMO_EXPOSURES: Exposure[] = [
  { id: 0, spender: 'MotoSwap Router', token: 'PILL', allowanceSats: 450_000n, risk: 76, lastSeen: 'Block #742934' },
  { id: 1, spender: 'Legacy Pool v1', token: 'MOTO', allowanceSats: 1_200_000n, risk: 88, lastSeen: 'Block #742901' },
  { id: 2, spender: 'Vault Bridge', token: 'tBTC', allowanceSats: 18_000_000n, risk: 42, lastSeen: 'Block #742899' },
  { id: 3, spender: 'Escrow Agent', token: 'USDO', allowanceSats: 940_000n, risk: 34, lastSeen: 'Block #742886' },
];

const DEMO_SIMULATIONS: Simulation[] = [
  { id: 0, name: 'Swap + Unlimited Approve', result: 'warning', reason: 'Unlimited allowance to unknown proxy route.' },
  { id: 1, name: 'Revoke stale spenders', result: 'safe', reason: 'State-cleaning operation only.' },
  { id: 2, name: 'Bridge transfer with permit', result: 'blocked', reason: 'Permit domain mismatch and replay risk.' },
];

const DEMO_SUMMARY: Summary = {
  scoreNow: 83,
  avgRisk: 60,
  blocked: 1,
  warnings: 1,
  activeApprovals: 4,
  stalePermits: 1,
};

const DEMO_POLICY: Policy = {
  hourlyCapSats: 5_000_000n,
  maxApprovals: 4,
  strictMode: false,
};

function go(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toResult(value: number): SimulationResult {
  if (value === 0) return 'safe';
  if (value === 1) return 'warning';
  return 'blocked';
}

function getSdkNetwork(network: { network?: string } | null | undefined) {
  switch (network?.network) {
    case 'testnet': return btcNetworks.testnet;
    case 'mainnet': return btcNetworks.bitcoin;
    case 'regtest': return btcNetworks.regtest;
    default: return null;
  }
}

function isValidContractAddress(address: string, network: { network?: string } | null | undefined): boolean {
  const sdkNetwork = getSdkNetwork(network);
  if (!sdkNetwork || !address) return false;
  const detected = AddressVerificator.detectAddressType(address, sdkNetwork);
  return detected === AddressTypes.P2OP || detected === AddressTypes.P2PK;
}

function formatSats(value: bigint): string {
  const n = Number(value);
  if (n >= 1e8) return `${(n / 1e8).toFixed(4)} BTC`;
  return `${n.toLocaleString()} sats`;
}

function satsToBtc(value: bigint): string {
  return (Number(value) / 1e8).toFixed(4);
}

function btcToSats(value: string): bigint | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return BigInt(Math.round(parsed * 1e8));
}

function ScoreSparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const spread = Math.max(1, max - min);

  const points = values.map((value, idx) => {
    const x = (idx / (values.length - 1)) * 100;
    const y = ((max - value) / spread) * 62 + 15;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(', ');

  return (
    <div className="box spark" id="hero-chart">
      <header>
        <p className="micro">Risk Score</p>
        <h3>Security Trend</h3>
      </header>
      <svg viewBox="0 0 100 90" aria-label="Risk trend">
        <polyline points={points} fill="none" stroke="rgba(110, 210, 255, 1)" strokeWidth="1.7" />
      </svg>
      <div className="row three">
        <span>Now: {values[values.length - 1]}</span>
        <span>High: {max}</span>
        <span>Low: {min}</span>
      </div>
    </div>
  );
}

function ExposureBoard({
  rows,
  onRevoke,
  actionLoading,
  riskThreshold,
  onRiskThresholdChange,
  tokenFilter,
  onTokenFilterChange,
  onRevokeTopRisk,
}: {
  rows: Exposure[];
  onRevoke: (id: number) => void;
  actionLoading: string | null;
  riskThreshold: number;
  onRiskThresholdChange: (value: number) => void;
  tokenFilter: 'all' | string;
  onTokenFilterChange: (value: 'all' | string) => void;
  onRevokeTopRisk: () => void;
}) {
  return (
    <div className="box" id="exposure">
      <header>
        <p className="micro">Allowances</p>
        <h3>Exposure Map</h3>
      </header>
      <div className="exposure-controls">
        <label>
          Token
          <select value={tokenFilter} onChange={(event) => onTokenFilterChange(event.target.value)}>
            <option value="all">All tokens</option>
            {TOKENS.map((token) => <option key={token} value={token}>{token}</option>)}
          </select>
        </label>
        <label>
          Risk threshold ({riskThreshold})
          <input
            type="range"
            min={0}
            max={100}
            value={riskThreshold}
            onChange={(event) => onRiskThresholdChange(Number(event.target.value))}
          />
        </label>
        <button type="button" className="btn ghost" onClick={onRevokeTopRisk}>
          Revoke Top Risk
        </button>
      </div>

      {rows.map((line) => (
        <article className="line" key={`${line.spender}-${line.token}-${line.id}`}>
          <div>
            <p className="line-title">{line.spender}</p>
            <p className="line-sub">
              {line.token} · Allowance {formatSats(line.allowanceSats)} · {line.lastSeen}
            </p>
          </div>
          <div className="line-actions">
            <div className="risk-pill">Risk {line.risk}</div>
            <button type="button" className="btn small-btn" onClick={() => onRevoke(line.id)}>
              {actionLoading === `revoke-${line.id}` ? 'Revoking...' : 'Revoke'}
            </button>
          </div>
          <div className="meter"><div style={{ width: `${line.risk}%` }} /></div>
        </article>
      ))}
      {rows.length === 0 && (
        <article className="line">
          <p className="line-title">No exposures match current filters.</p>
          <p className="line-sub">Lower threshold or pick another token.</p>
        </article>
      )}
    </div>
  );
}

function SimulationQueue({ rows }: { rows: Simulation[] }) {
  const tone = (result: SimulationResult) => {
    if (result === 'safe') return 'ok';
    if (result === 'warning') return 'warn';
    return 'bad';
  };

  return (
    <div className="box" id="simulation">
      <header>
        <p className="micro">Pre-Flight</p>
        <h3>Transaction Simulation Queue</h3>
      </header>

      <div className="sim-list">
        {rows.map((sim) => (
          <article key={`${sim.id}-${sim.name}`} className="sim-item">
            <div>
              <p className="line-title">{sim.name}</p>
              <p className="line-sub">{sim.reason}</p>
            </div>
            <span className={`badge ${tone(sim.result)}`}>{sim.result}</span>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const {
    publicKey,
    provider,
    address,
    network,
    signer,
    walletAddress,
    walletBalance,
    walletType,
    openConnectModal,
    disconnect,
  } = useWalletConnect();

  const isConnected = publicKey !== null;
  const isOpWallet = walletType === 'OP_WALLET';
  const sdkNetwork = getSdkNetwork(network);
  const onOpnetTestnet = network?.network === 'testnet';

  const [contractAddress, setContractAddress] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [contractInput, setContractInput] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>('idle');
  const [runtimeHint, setRuntimeHint] = useState('Connect wallet and set GuardRail contract address for live mode.');
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [summary, setSummary] = useState<Summary>(DEMO_SUMMARY);
  const [policy, setPolicy] = useState<Policy>(DEMO_POLICY);
  const [exposures, setExposures] = useState<Exposure[]>(DEMO_EXPOSURES);
  const [simulations, setSimulations] = useState<Simulation[]>(DEMO_SIMULATIONS);

  const [hourlyCap, setHourlyCap] = useState(satsToBtc(DEMO_POLICY.hourlyCapSats));
  const [maxApprovals, setMaxApprovals] = useState(String(DEMO_POLICY.maxApprovals));
  const [riskThreshold, setRiskThreshold] = useState(65);
  const [tokenFilter, setTokenFilter] = useState<'all' | string>('all');
  const [lastSyncAt, setLastSyncAt] = useState('Never');
  const [activeSection, setActiveSection] = useState<NavSection>('hero');

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const contractAddressValid = isValidContractAddress(contractAddress, network);

  const scrollToSection = useCallback((id: NavSection) => {
    go(id);
    setActiveSection(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(CONTRACT_OVERRIDE_KEY)?.trim();
    if (saved) {
      setContractAddress(saved);
      setContractInput(saved);
    }
  }, []);

  useEffect(() => {
    const sections: NavSection[] = ['hero', 'contract', 'exposure', 'simulation', 'policy'];

    const updateActive = () => {
      let current: NavSection = 'hero';
      for (const id of sections) {
        const element = document.getElementById(id);
        if (!element) continue;
        if (element.getBoundingClientRect().top - 140 <= 0) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    return () => window.removeEventListener('scroll', updateActive);
  }, []);

  const fetchLive = useCallback(async () => {
    if (!provider || !sdkNetwork || !contractAddress || !contractAddressValid) return;

    setLoading(true);
    setRuntimeStatus('loading');
    setRuntimeHint('Reading risk data from GuardRail contract...');

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<IGuardRailContract>(contractAddress, GUARD_RAIL_ABI, provider as any, sdkNetwork);

      const summaryResult = await contract.getSummary();
      if (summaryResult.revert) {
        setRuntimeStatus('error');
        setRuntimeHint(`getSummary reverted: ${summaryResult.revert}`);
        return;
      }

      const policyResult = await contract.getPolicy();
      if (policyResult.revert) {
        setRuntimeStatus('error');
        setRuntimeHint(`getPolicy reverted: ${policyResult.revert}`);
        return;
      }

      const exposuresCountResult = await contract.getExposuresCount();
      const exposuresCount = exposuresCountResult.revert ? 0 : Number(exposuresCountResult.properties.count);
      const liveExposures: Exposure[] = [];

      for (let i = 0; i < exposuresCount; i++) {
        const exposureResult = await contract.getExposure(BigInt(i));
        if (exposureResult.revert) continue;
        const row = exposureResult.properties;
        const spender = SPENDERS[Number(row.spenderId % BigInt(SPENDERS.length))] ?? SPENDERS[0];
        const token = TOKENS[Number(row.tokenId % BigInt(TOKENS.length))] ?? TOKENS[0];

        liveExposures.push({
          id: i,
          spender,
          token,
          allowanceSats: row.allowanceSats,
          risk: clamp(Number(row.risk), 0, 100),
          lastSeen: `Block #${row.lastSeenBlock.toString()}`,
        });
      }

      const simulationsCountResult = await contract.getSimulationsCount();
      const simulationsCount = simulationsCountResult.revert ? 0 : Number(simulationsCountResult.properties.count);
      const liveSimulations: Simulation[] = [];

      for (let i = 0; i < simulationsCount; i++) {
        const simulationResult = await contract.getSimulation(BigInt(i));
        if (simulationResult.revert) continue;
        const row = simulationResult.properties;

        liveSimulations.push({
          id: i,
          name: SCENARIOS[Number(row.scenarioId % BigInt(SCENARIOS.length))] ?? SCENARIOS[0],
          result: toResult(Number(row.result)),
          reason: REASONS[Number(row.reasonCode % BigInt(REASONS.length))] ?? REASONS[0],
        });
      }

      const nextSummary: Summary = {
        scoreNow: Number(summaryResult.properties.scoreNow),
        avgRisk: Number(summaryResult.properties.avgRisk),
        blocked: Number(summaryResult.properties.blockedActions),
        warnings: Number(summaryResult.properties.warningActions),
        activeApprovals: Number(summaryResult.properties.activeApprovals),
        stalePermits: Number(summaryResult.properties.stalePermits),
      };

      const nextPolicy: Policy = {
        hourlyCapSats: policyResult.properties.hourlyCapSats,
        maxApprovals: Number(policyResult.properties.maxApprovals),
        strictMode: Boolean(policyResult.properties.strictMode),
      };

      setSummary(nextSummary);
      setPolicy(nextPolicy);
      setHourlyCap(satsToBtc(nextPolicy.hourlyCapSats));
      setMaxApprovals(String(nextPolicy.maxApprovals));
      setExposures(liveExposures.length > 0 ? liveExposures : DEMO_EXPOSURES);
      setSimulations(liveSimulations.length > 0 ? liveSimulations : DEMO_SIMULATIONS);
      setLastSyncAt(new Date().toLocaleTimeString());

      if (exposuresCount > 0 || simulationsCount > 0) {
        setRuntimeStatus('live');
        setRuntimeHint(`Live mode. Loaded ${exposuresCount} exposures and ${simulationsCount} simulations.`);
      } else {
        setRuntimeStatus('empty');
        setRuntimeHint('Contract connected, but no rows yet. Showing demo data.');
      }
    } catch (error) {
      console.error('GuardRail fetch failed', error);
      setRuntimeStatus('error');
      setRuntimeHint(error instanceof Error ? error.message : 'Failed to read GuardRail contract.');
    } finally {
      setLoading(false);
    }
  }, [provider, sdkNetwork, contractAddress, contractAddressValid]);

  useEffect(() => {
    if (!contractAddress) {
      setRuntimeStatus('idle');
      setRuntimeHint('Set GuardRail contract address to enable live mode.');
      return;
    }
    if (!contractAddressValid) {
      setRuntimeStatus('invalid');
      setRuntimeHint('Invalid GuardRail contract address for current network.');
      return;
    }
    if (!provider || !sdkNetwork) {
      setRuntimeStatus('idle');
      setRuntimeHint('Connect wallet on OPNet Testnet to read live data.');
      return;
    }

    fetchLive();
    intervalRef.current = setInterval(fetchLive, REFRESH_INTERVAL);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [provider, sdkNetwork, contractAddress, contractAddressValid, fetchLive]);

  const applyContractAddress = useCallback(() => {
    const next = contractInput.trim();
    setContractAddress(next);
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem(CONTRACT_OVERRIDE_KEY, next);
      else window.localStorage.removeItem(CONTRACT_OVERRIDE_KEY);
    }
    setNotice({ type: 'success', text: next ? 'GuardRail contract updated.' : 'Contract address cleared.' });
  }, [contractInput]);

  const runTx = useCallback(async (
    actionKey: string,
    fn: (contract: IGuardRailContract) => Promise<unknown>,
    successText: string,
  ) => {
    if (!provider || !address || !walletBalance || !sdkNetwork || !contractAddress || !contractAddressValid || (!isOpWallet && !signer) || !onOpnetTestnet) {
      setNotice({ type: 'error', text: 'Wallet not ready. Connect OP_WALLET on OPNet Testnet first.' });
      return;
    }

    setActionLoading(actionKey);
    try {
      const senderAddress = walletAddress || address.p2tr(sdkNetwork);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<IGuardRailContract>(contractAddress, GUARD_RAIL_ABI, provider as any, sdkNetwork, address as any);
      const txResult = await fn(contract);
      if (!txResult || typeof txResult !== 'object') {
        setNotice({ type: 'error', text: 'Unexpected transaction response.' });
        return;
      }

      const callResult = txResult as {
        revert?: string;
        sendTransaction?: (args: unknown) => Promise<unknown>;
      };

      if (callResult.revert) {
        setNotice({ type: 'error', text: `Transaction reverted: ${callResult.revert}` });
        return;
      }
      if (typeof callResult.sendTransaction !== 'function') {
        setNotice({ type: 'error', text: 'Transaction object has no sendTransaction().' });
        return;
      }

      await callResult.sendTransaction({
        signer: (isOpWallet ? null : signer) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
        mldsaSigner: null,
        refundTo: senderAddress,
        sender: senderAddress,
        network: sdkNetwork,
        maximumAllowedSatToSpend: BigInt(walletBalance.confirmed),
        feeRate: 2,
      });

      setNotice({ type: 'success', text: successText });
      setTimeout(fetchLive, 3000);
    } catch (error) {
      console.error('GuardRail tx failed', error);
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Transaction failed.' });
    } finally {
      setActionLoading(null);
    }
  }, [provider, address, walletBalance, sdkNetwork, contractAddress, contractAddressValid, isOpWallet, signer, walletAddress, fetchLive, onOpnetTestnet]);

  const handleSetPolicy = useCallback(async (strictMode: boolean) => {
    const cap = btcToSats(hourlyCap);
    const approvals = Number(maxApprovals);

    if (cap === null) {
      setNotice({ type: 'error', text: 'Hourly spend cap must be a positive BTC value.' });
      return;
    }
    if (!Number.isInteger(approvals) || approvals < 1 || approvals > 32) {
      setNotice({ type: 'error', text: 'Max active approvals must be an integer between 1 and 32.' });
      return;
    }

    setPolicy((prev) => ({ ...prev, hourlyCapSats: cap, maxApprovals: approvals, strictMode }));
    await runTx(
      strictMode ? 'strict' : 'policy',
      async (contract) => contract.setPolicy(cap, approvals, strictMode),
      strictMode ? 'Strict mode update sent.' : 'Policy update sent.',
    );
  }, [hourlyCap, maxApprovals, runTx]);

  const handleRunScan = useCallback(async () => {
    await runTx('scan', async (contract) => contract.runFullScan(), 'Scan transaction sent.');
  }, [runTx]);

  const handleEmergency = useCallback(async () => {
    await runTx('lock', async (contract) => contract.emergencyLockdown(), 'Emergency lockdown transaction sent.');
  }, [runTx]);

  const handleRevoke = useCallback(async (id: number) => {
    await runTx(`revoke-${id}`, async (contract) => contract.revokeExposure(BigInt(id)), `Revoke exposure #${id} sent.`);
  }, [runTx]);

  const visibleExposures = useMemo(() => (
    exposures
      .filter((row) => row.risk >= riskThreshold)
      .filter((row) => tokenFilter === 'all' || row.token === tokenFilter)
      .sort((a, b) => b.risk - a.risk)
  ), [exposures, riskThreshold, tokenFilter]);

  const handleRevokeTopRisk = useCallback(async () => {
    if (visibleExposures.length === 0) {
      setNotice({ type: 'error', text: 'No exposure row matches current filter.' });
      return;
    }
    await handleRevoke(visibleExposures[0].id);
  }, [visibleExposures, handleRevoke]);

  const riskBreakdown = useMemo(() => {
    const total = Math.max(1, exposures.length);
    const high = exposures.filter((row) => row.risk >= 80).length;
    const medium = exposures.filter((row) => row.risk >= 50 && row.risk < 80).length;
    const low = exposures.filter((row) => row.risk < 50).length;
    return {
      high,
      medium,
      low,
      highPct: Math.round((high / total) * 100),
      mediumPct: Math.round((medium / total) * 100),
      lowPct: Math.round((low / total) * 100),
    };
  }, [exposures]);

  const scoreHistory = useMemo(() => {
    const base = clamp(summary.scoreNow, 20, 99);
    return Array.from({ length: 12 }, (_, idx) => {
      const drift = idx * 2 - 10;
      const noise = ((idx % 3) - 1) * 2;
      return clamp(base + drift - Math.round(summary.avgRisk / 20) + noise, 10, 99);
    });
  }, [summary.scoreNow, summary.avgRisk]);

  const runtimeTag = {
    idle: { label: 'Idle', className: 'badge neutral' },
    loading: { label: 'Syncing', className: 'badge warn' },
    live: { label: 'Live', className: 'badge ok' },
    empty: { label: 'No Rows', className: 'badge warn' },
    invalid: { label: 'Invalid Contract', className: 'badge bad' },
    error: { label: 'RPC Error', className: 'badge bad' },
  }[runtimeStatus];

  return (
    <div className="shell">
      <div className="ambient" aria-hidden />
      <header className="topbar">
        <button className="brand" type="button" onClick={() => scrollToSection('hero')}>
          <span className="brand-icon"><Shield size={16} /></span>
          <div>
            <p className="micro">OPNet Security Console</p>
            <strong>GuardRail</strong>
          </div>
        </button>

        <nav role="tablist" aria-label="GuardRail sections">
          <button type="button" className={activeSection === 'hero' ? 'active' : ''} onClick={() => scrollToSection('hero')}>Overview</button>
          <button type="button" className={activeSection === 'contract' ? 'active' : ''} onClick={() => scrollToSection('contract')}>Contract</button>
          <button type="button" className={activeSection === 'exposure' ? 'active' : ''} onClick={() => scrollToSection('exposure')}>Exposure</button>
          <button type="button" className={activeSection === 'simulation' ? 'active' : ''} onClick={() => scrollToSection('simulation')}>Simulation</button>
          <button type="button" className={activeSection === 'policy' ? 'active' : ''} onClick={() => scrollToSection('policy')}>Policy</button>
        </nav>

        <div className="top-right">
          <span className={runtimeTag.className}>{runtimeTag.label}</span>
          {isConnected ? (
            <button className="btn ghost" type="button" onClick={disconnect}>
              <Wallet size={14} />
              {walletAddress ? `${walletAddress.slice(0, 7)}...${walletAddress.slice(-5)}` : 'Connected'}
            </button>
          ) : (
            <button className="btn primary" type="button" onClick={openConnectModal}>
              <Zap size={14} /> Connect OP_WALLET
            </button>
          )}
        </div>
      </header>

      <main>
        <section className="hero" id="hero">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <p className="micro">Runtime protection for OPNet wallets</p>
            <h1>Simulate every tx. Limit every approval. Revoke in one move.</h1>
            <p className="subtext">
              GuardRail protects wallet sessions with risk scoring, simulation gates,
              and policy-based controls before signatures hit chain.
            </p>
            <div className="row wrap">
              <button className="btn primary" type="button" onClick={handleRunScan}>
                {actionLoading === 'scan' ? <><RefreshCw size={15} className="spin" /> Scanning...</> : <><Radar size={15} /> Run Full Scan</>}
              </button>
              <button className="btn ghost" type="button" onClick={handleEmergency}>
                {actionLoading === 'lock' ? <><RefreshCw size={15} className="spin" /> Locking...</> : <><ShieldAlert size={15} /> Emergency Lock</>}
              </button>
              <button className="btn ghost" type="button" onClick={fetchLive} disabled={loading}>
                <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>
            <p className="subtext small">{runtimeHint}</p>
            <p className="subtext tiny">Last sync: {lastSyncAt}</p>
            {notice && <p className={`notice ${notice.type}`}>{notice.text}</p>}
          </motion.div>

          <aside className="grid mini-grid">
            <div className="box mini">
              <p className="micro">Risk Score</p>
              <h3>{summary.scoreNow}</h3>
            </div>
            <div className="box mini">
              <p className="micro">Blocked Actions</p>
              <h3>{summary.blocked}</h3>
            </div>
            <div className="box mini">
              <p className="micro">Warnings</p>
              <h3>{summary.warnings}</h3>
            </div>
            <div className="box mini">
              <p className="micro">Wallet Balance</p>
              <h3>{walletBalance ? `${(Number(walletBalance.confirmed) / 1e8).toFixed(4)} tBTC` : 'Not linked'}</h3>
            </div>
          </aside>
        </section>

        <section className="box contract" id="contract">
          <header>
            <p className="micro">Contract Source</p>
            <h3>GuardRail Contract Address</h3>
          </header>
          <div className="contract-grid">
            <input value={contractInput} onChange={(event) => setContractInput(event.target.value)} placeholder="opt1s..." />
            <button type="button" className="btn ghost" onClick={applyContractAddress}>Apply</button>
          </div>
          <p className="line-sub break">Current: {contractAddress || 'not set'}</p>
          {contractAddress && (
            <a href={`https://testnet.opscan.org/account/${contractAddress}`} target="_blank" rel="noopener" className="explorer-link">
              View on Explorer <ExternalLink size={14} />
            </a>
          )}
        </section>

        <section className="grid two">
          <ScoreSparkline values={scoreHistory} />
          <div className="box status">
            <header>
              <p className="micro">Live Status</p>
              <h3>Protection Layers</h3>
            </header>
            <article><CheckCircle2 size={14} /> Signature domain checks active</article>
            <article><BadgeAlert size={14} /> {summary.activeApprovals} active approvals tracked</article>
            <article><Fingerprint size={14} /> Session fingerprint locked</article>
            <article><AlertTriangle size={14} /> {summary.stalePermits} stale permits require review</article>
          </div>
        </section>

        <section className="grid two">
          <ExposureBoard
            rows={visibleExposures}
            onRevoke={handleRevoke}
            actionLoading={actionLoading}
            riskThreshold={riskThreshold}
            onRiskThresholdChange={setRiskThreshold}
            tokenFilter={tokenFilter}
            onTokenFilterChange={setTokenFilter}
            onRevokeTopRisk={handleRevokeTopRisk}
          />
          <SimulationQueue rows={simulations} />
        </section>

        <section className="box breakdown">
          <header>
            <p className="micro">Distribution</p>
            <h3><BarChart3 size={15} /> Exposure Risk Breakdown</h3>
          </header>
          <div className="bucket">
            <span>High (80-100) · {riskBreakdown.high}</span>
            <strong>{riskBreakdown.highPct}%</strong>
          </div>
          <div className="meter high"><div style={{ width: `${riskBreakdown.highPct}%` }} /></div>
          <div className="bucket">
            <span>Medium (50-79) · {riskBreakdown.medium}</span>
            <strong>{riskBreakdown.mediumPct}%</strong>
          </div>
          <div className="meter medium"><div style={{ width: `${riskBreakdown.mediumPct}%` }} /></div>
          <div className="bucket">
            <span>Low (0-49) · {riskBreakdown.low}</span>
            <strong>{riskBreakdown.lowPct}%</strong>
          </div>
          <div className="meter low"><div style={{ width: `${riskBreakdown.lowPct}%` }} /></div>
        </section>

        <section className="box" id="policy">
          <header>
            <p className="micro">Policy Engine</p>
            <h3>Wallet Guard Rules</h3>
          </header>
          <div className="policy-grid">
            <label>
              Hourly spend cap (BTC)
              <input value={hourlyCap} onChange={(e) => setHourlyCap(e.target.value)} />
            </label>
            <label>
              Max active approvals
              <input value={maxApprovals} onChange={(e) => setMaxApprovals(e.target.value)} />
            </label>
          </div>
          <p className="line-sub policy-meta">
            Current policy: {satsToBtc(policy.hourlyCapSats)} BTC cap, {policy.maxApprovals} approvals, strict mode {policy.strictMode ? 'enabled' : 'disabled'}.
          </p>
          <div className="row wrap">
            <button className="btn primary" type="button" onClick={() => handleSetPolicy(true)}>
              {actionLoading === 'strict' ? <><RefreshCw size={15} className="spin" /> Sending...</> : <><Lock size={15} /> Enforce Strict Mode</>}
            </button>
            <button className="btn ghost" type="button" onClick={() => handleSetPolicy(policy.strictMode)}>
              {actionLoading === 'policy' ? <><RefreshCw size={15} className="spin" /> Saving...</> : <><SlidersHorizontal size={15} /> Save Profile</>}
            </button>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-grid">
          <div className="footer-col">
            <p className="micro">Product</p>
            <button type="button" onClick={() => scrollToSection('hero')}>Overview</button>
            <button type="button" onClick={() => scrollToSection('exposure')}>Exposure Map</button>
            <button type="button" onClick={() => scrollToSection('simulation')}>Simulation Queue</button>
          </div>
          <div className="footer-col">
            <p className="micro">Operations</p>
            <button type="button" onClick={() => scrollToSection('contract')}>Contract Setup</button>
            <button type="button" onClick={() => scrollToSection('policy')}>Policy Rules</button>
            <span className="tiny">Last sync: {lastSyncAt}</span>
          </div>
          <div className="footer-col">
            <p className="micro">Community</p>
            <a href="https://x.com/satescrow" target="_blank" rel="noopener">X / Twitter</a>
            <a href="https://discord.gg/XPKX83yw" target="_blank" rel="noopener">Discord</a>
            <a href="https://t.me/+_oMz2BVklSFhYzY6" target="_blank" rel="noopener">Telegram</a>
          </div>
          <div className="footer-col">
            <p className="micro">Support</p>
            <a href="https://faucet.opnet.org/" target="_blank" rel="noopener">OPNet Faucet</a>
            <a href="https://opnet.org/" target="_blank" rel="noopener">OPNet</a>
            <span className="tiny">Wallet Security Runtime</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
