import { Address, AddressMap } from '@btc-vision/transaction';
import { CallResult, OPNetEvent, IOP_NETContract } from 'opnet';

// ------------------------------------------------------------------
// Event Definitions
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Call Results
// ------------------------------------------------------------------

/**
 * @description Represents the result of the getSummary function call.
 */
export type GetSummary = CallResult<
    {
        scoreNow: bigint;
        avgRisk: bigint;
        blockedActions: bigint;
        warningActions: bigint;
        activeApprovals: bigint;
        stalePermits: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getPolicy function call.
 */
export type GetPolicy = CallResult<
    {
        hourlyCapSats: bigint;
        maxApprovals: bigint;
        strictMode: boolean;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getExposuresCount function call.
 */
export type GetExposuresCount = CallResult<
    {
        count: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getExposure function call.
 */
export type GetExposure = CallResult<
    {
        spenderId: bigint;
        tokenId: bigint;
        allowanceSats: bigint;
        risk: bigint;
        lastSeenBlock: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getSimulationsCount function call.
 */
export type GetSimulationsCount = CallResult<
    {
        count: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getSimulation function call.
 */
export type GetSimulation = CallResult<
    {
        scenarioId: bigint;
        result: bigint;
        reasonCode: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the runFullScan function call.
 */
export type RunFullScan = CallResult<{}, OPNetEvent<never>[]>;

/**
 * @description Represents the result of the emergencyLockdown function call.
 */
export type EmergencyLockdown = CallResult<{}, OPNetEvent<never>[]>;

/**
 * @description Represents the result of the setPolicy function call.
 */
export type SetPolicy = CallResult<{}, OPNetEvent<never>[]>;

/**
 * @description Represents the result of the revokeExposure function call.
 */
export type RevokeExposure = CallResult<{}, OPNetEvent<never>[]>;

// ------------------------------------------------------------------
// IGuardRail
// ------------------------------------------------------------------
export interface IGuardRail extends IOP_NETContract {
    getSummary(): Promise<GetSummary>;
    getPolicy(): Promise<GetPolicy>;
    getExposuresCount(): Promise<GetExposuresCount>;
    getExposure(index: bigint): Promise<GetExposure>;
    getSimulationsCount(): Promise<GetSimulationsCount>;
    getSimulation(index: bigint): Promise<GetSimulation>;
    runFullScan(): Promise<RunFullScan>;
    emergencyLockdown(): Promise<EmergencyLockdown>;
    setPolicy(hourlyCapSats: bigint, maxApprovals: number, strictMode: boolean): Promise<SetPolicy>;
    revokeExposure(index: bigint): Promise<RevokeExposure>;
}
