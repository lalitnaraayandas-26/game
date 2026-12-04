import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  normalizeRoomCode,
  type RacePhase,
} from '@apex-horizon/shared';

export interface RoomRegistryEntry {
  roomId: string;
  roomCode: string;
  phase: RacePhase;
  status: RacePhase;
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

class RoomCodeRegistry {
  private byCode = new Map<string, RoomRegistryEntry>();
  private codeByRoomId = new Map<string, string>();

  generateUniqueCode(): string {
    const existing = new Set(this.byCode.keys());
    const code = generateRoomCode(existing);
    if (
      code.length !== ROOM_CODE_LENGTH ||
      [...code].some((ch) => !ROOM_CODE_ALPHABET.includes(ch))
    ) {
      throw new Error(`Invalid generated room code: ${code}`);
    }
    return code;
  }

  register(entry: Omit<RoomRegistryEntry, 'status'>): RoomRegistryEntry {
    const code = normalizeRoomCode(entry.roomCode);
    const fullEntry: RoomRegistryEntry = {
      ...entry,
      roomCode: code,
      status: entry.phase,
    };
    const previousCode = this.codeByRoomId.get(entry.roomId);
    if (previousCode && previousCode !== code) {
      this.byCode.delete(previousCode);
    }
    this.byCode.set(code, fullEntry);
    this.codeByRoomId.set(entry.roomId, code);
    return fullEntry;
  }

  update(
    roomId: string,
    patch: Partial<Pick<RoomRegistryEntry, 'phase' | 'playerCount' | 'maxPlayers' | 'hostName'>>,
  ): RoomRegistryEntry | undefined {
    const code = this.codeByRoomId.get(roomId);
    if (!code) return undefined;
    const existing = this.byCode.get(code);
    if (!existing) return undefined;
    const nextPhase = patch.phase ?? existing.phase;
    const updated: RoomRegistryEntry = {
      ...existing,
      ...patch,
      phase: nextPhase,
      status: nextPhase,
    };
    this.byCode.set(code, updated);
    return updated;
  }

  lookup(rawCode: string): RoomRegistryEntry | undefined {
    const code = normalizeRoomCode(rawCode);
    if (!code) return undefined;
    return this.byCode.get(code);
  }

  unregisterByRoomId(roomId: string): void {
    const code = this.codeByRoomId.get(roomId);
    if (code) {
      this.byCode.delete(code);
      this.codeByRoomId.delete(roomId);
    }
  }

  clear(): void {
    this.byCode.clear();
    this.codeByRoomId.clear();
  }

  size(): number {
    return this.byCode.size;
  }
}

export const roomCodeRegistry = new RoomCodeRegistry();
export { RoomCodeRegistry };
