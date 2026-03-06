import { ABIDataTypes } from '@btc-vision/transaction';
import { BitcoinAbiTypes } from 'opnet';
import type { BaseContractProperties, BitcoinInterfaceAbi, CallResult } from 'opnet';

export type GetSummaryResult = CallResult<{
  scoreNow: bigint;
  avgRisk: bigint;
  blockedActions: bigint;
  warningActions: bigint;
  activeApprovals: bigint;
  stalePermits: bigint;
}>;

export type GetPolicyResult = CallResult<{
  hourlyCapSats: bigint;
  maxApprovals: bigint;
  strictMode: boolean;
}>;

export type GetExposuresCountResult = CallResult<{ count: bigint }>;

export type GetExposureResult = CallResult<{
  spenderId: bigint;
  tokenId: bigint;
  allowanceSats: bigint;
  risk: bigint;
  lastSeenBlock: bigint;
}>;

export type GetSimulationsCountResult = CallResult<{ count: bigint }>;

export type GetSimulationResult = CallResult<{
  scenarioId: bigint;
  result: bigint;
  reasonCode: bigint;
}>;

export type RunFullScanResult = CallResult<Record<string, never>>;
export type EmergencyLockdownResult = CallResult<Record<string, never>>;
export type SetPolicyResult = CallResult<Record<string, never>>;
export type RevokeExposureResult = CallResult<Record<string, never>>;

export interface IGuardRailContract extends BaseContractProperties {
  getSummary(): Promise<GetSummaryResult>;
  getPolicy(): Promise<GetPolicyResult>;
  getExposuresCount(): Promise<GetExposuresCountResult>;
  getExposure(index: bigint): Promise<GetExposureResult>;
  getSimulationsCount(): Promise<GetSimulationsCountResult>;
  getSimulation(index: bigint): Promise<GetSimulationResult>;

  runFullScan(): Promise<RunFullScanResult>;
  emergencyLockdown(): Promise<EmergencyLockdownResult>;
  setPolicy(hourlyCapSats: bigint, maxApprovals: number, strictMode: boolean): Promise<SetPolicyResult>;
  revokeExposure(index: bigint): Promise<RevokeExposureResult>;
}

export const GUARD_RAIL_ABI: BitcoinInterfaceAbi = [
  {
    name: 'getSummary',
    constant: true,
    inputs: [],
    outputs: [
      { name: 'scoreNow', type: ABIDataTypes.UINT256 },
      { name: 'avgRisk', type: ABIDataTypes.UINT256 },
      { name: 'blockedActions', type: ABIDataTypes.UINT256 },
      { name: 'warningActions', type: ABIDataTypes.UINT256 },
      { name: 'activeApprovals', type: ABIDataTypes.UINT256 },
      { name: 'stalePermits', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getPolicy',
    constant: true,
    inputs: [],
    outputs: [
      { name: 'hourlyCapSats', type: ABIDataTypes.UINT256 },
      { name: 'maxApprovals', type: ABIDataTypes.UINT256 },
      { name: 'strictMode', type: ABIDataTypes.BOOL },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getExposuresCount',
    constant: true,
    inputs: [],
    outputs: [{ name: 'count', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getExposure',
    constant: true,
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [
      { name: 'spenderId', type: ABIDataTypes.UINT256 },
      { name: 'tokenId', type: ABIDataTypes.UINT256 },
      { name: 'allowanceSats', type: ABIDataTypes.UINT256 },
      { name: 'risk', type: ABIDataTypes.UINT256 },
      { name: 'lastSeenBlock', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getSimulationsCount',
    constant: true,
    inputs: [],
    outputs: [{ name: 'count', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getSimulation',
    constant: true,
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [
      { name: 'scenarioId', type: ABIDataTypes.UINT256 },
      { name: 'result', type: ABIDataTypes.UINT256 },
      { name: 'reasonCode', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'runFullScan',
    inputs: [],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'emergencyLockdown',
    inputs: [],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'setPolicy',
    inputs: [
      { name: 'hourlyCapSats', type: ABIDataTypes.UINT256 },
      { name: 'maxApprovals', type: ABIDataTypes.UINT8 },
      { name: 'strictMode', type: ABIDataTypes.BOOL },
    ],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'revokeExposure',
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
];
