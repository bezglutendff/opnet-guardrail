import { u256 } from '@btc-vision/as-bignum/assembly';
import {
    Blockchain,
    BytesWriter,
    Calldata,
    OP_NET,
    Revert,
    StoredU256,
    U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';
import { EMPTY_POINTER } from '@btc-vision/btc-runtime/runtime/math/bytes';

const policyHourlyCapPointer: u16 = Blockchain.nextPointer;
const policyMaxApprovalsPointer: u16 = Blockchain.nextPointer;
const policyStrictModePointer: u16 = Blockchain.nextPointer;

const summaryScoreNowPointer: u16 = Blockchain.nextPointer;
const summaryAvgRiskPointer: u16 = Blockchain.nextPointer;
const summaryBlockedPointer: u16 = Blockchain.nextPointer;
const summaryWarningsPointer: u16 = Blockchain.nextPointer;
const summaryActiveApprovalsPointer: u16 = Blockchain.nextPointer;
const summaryStalePermitsPointer: u16 = Blockchain.nextPointer;

const exposuresCountPointer: u16 = Blockchain.nextPointer;
const simulationsCountPointer: u16 = Blockchain.nextPointer;

const EXPOSURES_BASE_POINTER: u16 = 420;
const EXPOSURE_SLOTS: u16 = 5;
const MAX_EXPOSURES: u32 = 64;

const SIMULATIONS_BASE_POINTER: u16 = 860;
const SIMULATION_SLOTS: u16 = 3;
const MAX_SIMULATIONS: u32 = 96;

@final
export class GuardRail extends OP_NET {
    private readonly policyHourlyCapSats: StoredU256;
    private readonly policyMaxApprovals: StoredU256;
    private readonly policyStrictMode: StoredU256;

    private readonly summaryScoreNow: StoredU256;
    private readonly summaryAvgRisk: StoredU256;
    private readonly summaryBlocked: StoredU256;
    private readonly summaryWarnings: StoredU256;
    private readonly summaryActiveApprovals: StoredU256;
    private readonly summaryStalePermits: StoredU256;

    private readonly exposuresCount: StoredU256;
    private readonly simulationsCount: StoredU256;

    public constructor() {
        super();

        this.policyHourlyCapSats = new StoredU256(policyHourlyCapPointer, EMPTY_POINTER);
        this.policyMaxApprovals = new StoredU256(policyMaxApprovalsPointer, EMPTY_POINTER);
        this.policyStrictMode = new StoredU256(policyStrictModePointer, EMPTY_POINTER);

        this.summaryScoreNow = new StoredU256(summaryScoreNowPointer, EMPTY_POINTER);
        this.summaryAvgRisk = new StoredU256(summaryAvgRiskPointer, EMPTY_POINTER);
        this.summaryBlocked = new StoredU256(summaryBlockedPointer, EMPTY_POINTER);
        this.summaryWarnings = new StoredU256(summaryWarningsPointer, EMPTY_POINTER);
        this.summaryActiveApprovals = new StoredU256(summaryActiveApprovalsPointer, EMPTY_POINTER);
        this.summaryStalePermits = new StoredU256(summaryStalePermitsPointer, EMPTY_POINTER);

        this.exposuresCount = new StoredU256(exposuresCountPointer, EMPTY_POINTER);
        this.simulationsCount = new StoredU256(simulationsCountPointer, EMPTY_POINTER);
    }

    public override onDeployment(_: Calldata): void {
        this.policyHourlyCapSats.value = u256.fromU32(5_000_000);
        this.policyMaxApprovals.value = u256.fromU32(4);
        this.policyStrictMode.value = u256.Zero;

        this.exposuresCount.value = u256.Zero;
        this.simulationsCount.value = u256.Zero;

        const blockNow: u32 = <u32>Blockchain.block.number;
        this.addExposure(0, 1, u256.fromU32(450_000), 76, blockNow);
        this.addExposure(1, 0, u256.fromU32(1_200_000), 88, blockNow);
        this.addExposure(2, 2, u256.fromU32(18_000_000), 42, blockNow);
        this.addExposure(3, 3, u256.fromU32(940_000), 34, blockNow);

        this.addSimulation(0, 1, 1);
        this.addSimulation(1, 0, 4);
        this.addSimulation(2, 2, 2);

        this.recomputeSummary();
    }

    private exposurePointer(index: u32, fieldOffset: u16): u16 {
        return EXPOSURES_BASE_POINTER + <u16>(index * EXPOSURE_SLOTS) + fieldOffset;
    }

    private exposureField(index: u32, fieldOffset: u16): StoredU256 {
        return new StoredU256(this.exposurePointer(index, fieldOffset), EMPTY_POINTER);
    }

    private simulationPointer(index: u32, fieldOffset: u16): u16 {
        return SIMULATIONS_BASE_POINTER + <u16>(index * SIMULATION_SLOTS) + fieldOffset;
    }

    private simulationField(index: u32, fieldOffset: u16): StoredU256 {
        return new StoredU256(this.simulationPointer(index, fieldOffset), EMPTY_POINTER);
    }

    private addExposure(
        spenderId: u32,
        tokenId: u32,
        allowanceSats: u256,
        risk: u32,
        lastSeenBlock: u32,
    ): void {
        const count: u32 = this.exposuresCount.value.toU32();
        if (count >= MAX_EXPOSURES) {
            return;
        }

        this.exposureField(count, 0).value = u256.fromU32(spenderId);
        this.exposureField(count, 1).value = u256.fromU32(tokenId);
        this.exposureField(count, 2).value = allowanceSats;
        this.exposureField(count, 3).value = u256.fromU32(risk);
        this.exposureField(count, 4).value = u256.fromU32(lastSeenBlock);

        this.exposuresCount.value = u256.fromU32(count + 1);
    }

    private addSimulation(scenarioId: u32, result: u32, reasonCode: u32): void {
        const count: u32 = this.simulationsCount.value.toU32();
        if (count >= MAX_SIMULATIONS) {
            return;
        }

        this.simulationField(count, 0).value = u256.fromU32(scenarioId);
        this.simulationField(count, 1).value = u256.fromU32(result);
        this.simulationField(count, 2).value = u256.fromU32(reasonCode);

        this.simulationsCount.value = u256.fromU32(count + 1);
    }

    private ensureExposureIndex(index: u32): void {
        if (index >= this.exposuresCount.value.toU32()) {
            throw new Revert('Exposure index out of bounds');
        }
    }

    private ensureSimulationIndex(index: u32): void {
        if (index >= this.simulationsCount.value.toU32()) {
            throw new Revert('Simulation index out of bounds');
        }
    }

    private recomputeSummary(): void {
        const exposureCount: u32 = this.exposuresCount.value.toU32();
        const simulationCount: u32 = this.simulationsCount.value.toU32();
        const blockNow: u32 = <u32>Blockchain.block.number;

        let totalRisk: u32 = 0;
        let stale: u32 = 0;

        for (let i: u32 = 0; i < exposureCount; i++) {
            const risk: u32 = this.exposureField(i, 3).value.toU32();
            const lastSeen: u32 = this.exposureField(i, 4).value.toU32();
            totalRisk += risk;

            if (lastSeen + 120 < blockNow) {
                stale++;
            }
        }

        let blocked: u32 = 0;
        let warnings: u32 = 0;

        for (let i: u32 = 0; i < simulationCount; i++) {
            const result: u32 = this.simulationField(i, 1).value.toU32();
            if (result == 2) {
                blocked++;
            } else if (result == 1) {
                warnings++;
            }
        }

        const avgRisk: u32 = exposureCount > 0 ? totalRisk / exposureCount : 0;
        const penaltyPerBlocked: u32 = this.policyStrictMode.value.toU32() == 1 ? 8 : 5;

        let score: i32 = 100;
        score -= <i32>avgRisk;
        score -= <i32>(blocked * penaltyPerBlocked);
        score -= <i32>(warnings * 2);

        if (score < 5) {
            score = 5;
        }
        if (score > 99) {
            score = 99;
        }

        this.summaryScoreNow.value = u256.fromU32(<u32>score);
        this.summaryAvgRisk.value = u256.fromU32(avgRisk);
        this.summaryBlocked.value = u256.fromU32(blocked);
        this.summaryWarnings.value = u256.fromU32(warnings);
        this.summaryActiveApprovals.value = u256.fromU32(exposureCount);
        this.summaryStalePermits.value = u256.fromU32(stale);
    }

    @method()
    @returns(
        { name: 'scoreNow', type: ABIDataTypes.UINT256 },
        { name: 'avgRisk', type: ABIDataTypes.UINT256 },
        { name: 'blockedActions', type: ABIDataTypes.UINT256 },
        { name: 'warningActions', type: ABIDataTypes.UINT256 },
        { name: 'activeApprovals', type: ABIDataTypes.UINT256 },
        { name: 'stalePermits', type: ABIDataTypes.UINT256 },
    )
    public getSummary(_: Calldata): BytesWriter {
        const w = new BytesWriter(U256_BYTE_LENGTH * 6);
        w.writeU256(this.summaryScoreNow.value);
        w.writeU256(this.summaryAvgRisk.value);
        w.writeU256(this.summaryBlocked.value);
        w.writeU256(this.summaryWarnings.value);
        w.writeU256(this.summaryActiveApprovals.value);
        w.writeU256(this.summaryStalePermits.value);
        return w;
    }

    @method()
    @returns(
        { name: 'hourlyCapSats', type: ABIDataTypes.UINT256 },
        { name: 'maxApprovals', type: ABIDataTypes.UINT256 },
        { name: 'strictMode', type: ABIDataTypes.BOOL },
    )
    public getPolicy(_: Calldata): BytesWriter {
        const w = new BytesWriter(U256_BYTE_LENGTH * 2 + 1);
        w.writeU256(this.policyHourlyCapSats.value);
        w.writeU256(this.policyMaxApprovals.value);
        w.writeBoolean(this.policyStrictMode.value.toU32() == 1);
        return w;
    }

    @method()
    @returns({ name: 'count', type: ABIDataTypes.UINT256 })
    public getExposuresCount(_: Calldata): BytesWriter {
        const w = new BytesWriter(U256_BYTE_LENGTH);
        w.writeU256(this.exposuresCount.value);
        return w;
    }

    @method({ name: 'index', type: ABIDataTypes.UINT256 })
    @returns(
        { name: 'spenderId', type: ABIDataTypes.UINT256 },
        { name: 'tokenId', type: ABIDataTypes.UINT256 },
        { name: 'allowanceSats', type: ABIDataTypes.UINT256 },
        { name: 'risk', type: ABIDataTypes.UINT256 },
        { name: 'lastSeenBlock', type: ABIDataTypes.UINT256 },
    )
    public getExposure(calldata: Calldata): BytesWriter {
        const index: u32 = calldata.readU256().toU32();
        this.ensureExposureIndex(index);

        const w = new BytesWriter(U256_BYTE_LENGTH * 5);
        w.writeU256(this.exposureField(index, 0).value);
        w.writeU256(this.exposureField(index, 1).value);
        w.writeU256(this.exposureField(index, 2).value);
        w.writeU256(this.exposureField(index, 3).value);
        w.writeU256(this.exposureField(index, 4).value);
        return w;
    }

    @method()
    @returns({ name: 'count', type: ABIDataTypes.UINT256 })
    public getSimulationsCount(_: Calldata): BytesWriter {
        const w = new BytesWriter(U256_BYTE_LENGTH);
        w.writeU256(this.simulationsCount.value);
        return w;
    }

    @method({ name: 'index', type: ABIDataTypes.UINT256 })
    @returns(
        { name: 'scenarioId', type: ABIDataTypes.UINT256 },
        { name: 'result', type: ABIDataTypes.UINT256 },
        { name: 'reasonCode', type: ABIDataTypes.UINT256 },
    )
    public getSimulation(calldata: Calldata): BytesWriter {
        const index: u32 = calldata.readU256().toU32();
        this.ensureSimulationIndex(index);

        const w = new BytesWriter(U256_BYTE_LENGTH * 3);
        w.writeU256(this.simulationField(index, 0).value);
        w.writeU256(this.simulationField(index, 1).value);
        w.writeU256(this.simulationField(index, 2).value);
        return w;
    }

    @method()
    public runFullScan(_: Calldata): BytesWriter {
        const count: u32 = this.exposuresCount.value.toU32();
        const blockNow: u32 = <u32>Blockchain.block.number;

        for (let i: u32 = 0; i < count; i++) {
            const oldRisk: u32 = this.exposureField(i, 3).value.toU32();
            const drift: u32 = 1 + ((blockNow + i) % 4);
            const nextRisk: u32 = (oldRisk + drift) % 100;
            this.exposureField(i, 3).value = u256.fromU32(nextRisk);
            this.exposureField(i, 4).value = u256.fromU32(blockNow);
        }

        const scenarioId: u32 = blockNow % 4;
        const result: u32 = blockNow % 3;
        const reasonCode: u32 = result == 0 ? 0 : (result == 1 ? 1 : 2);
        this.addSimulation(scenarioId, result, reasonCode);

        this.recomputeSummary();
        return new BytesWriter(0);
    }

    @method()
    public emergencyLockdown(_: Calldata): BytesWriter {
        this.policyStrictMode.value = u256.One;
        this.addSimulation(3, 2, 2);
        this.recomputeSummary();
        return new BytesWriter(0);
    }

    @method(
        { name: 'hourlyCapSats', type: ABIDataTypes.UINT256 },
        { name: 'maxApprovals', type: ABIDataTypes.UINT8 },
        { name: 'strictMode', type: ABIDataTypes.BOOL },
    )
    public setPolicy(calldata: Calldata): BytesWriter {
        const hourlyCapSats: u256 = calldata.readU256();
        const maxApprovals: u8 = calldata.readU8();
        const strictMode: bool = calldata.readBoolean();

        if (hourlyCapSats == u256.Zero) {
            throw new Revert('Hourly cap must be > 0');
        }
        if (maxApprovals == 0 || maxApprovals > 32) {
            throw new Revert('Max approvals must be 1..32');
        }

        this.policyHourlyCapSats.value = hourlyCapSats;
        this.policyMaxApprovals.value = u256.fromU32(maxApprovals);
        this.policyStrictMode.value = strictMode ? u256.One : u256.Zero;

        this.recomputeSummary();
        return new BytesWriter(0);
    }

    @method({ name: 'index', type: ABIDataTypes.UINT256 })
    public revokeExposure(calldata: Calldata): BytesWriter {
        const index: u32 = calldata.readU256().toU32();
        this.ensureExposureIndex(index);

        const count: u32 = this.exposuresCount.value.toU32();
        const last: u32 = count - 1;

        if (index != last) {
            this.exposureField(index, 0).value = this.exposureField(last, 0).value;
            this.exposureField(index, 1).value = this.exposureField(last, 1).value;
            this.exposureField(index, 2).value = this.exposureField(last, 2).value;
            this.exposureField(index, 3).value = this.exposureField(last, 3).value;
            this.exposureField(index, 4).value = this.exposureField(last, 4).value;
        }

        this.exposuresCount.value = u256.fromU32(last);
        this.recomputeSummary();

        return new BytesWriter(0);
    }
}
