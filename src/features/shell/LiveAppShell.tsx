import type {PrewarSnapshot} from '../leadership/prewar/contract'
import {loadLinkedPrewarInput} from '../leadership/prewar/linked-loader'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  HonjinConnection,
} from '../../app/connect'
import type {
  HonjinRuntime,
} from '../../app/runtime'
import type {
  SharedTravelObservationLoader,
} from '../../api/honjin-intel/live'
import type {
  SharedActivitySummaryLoader,
} from '../../api/honjin-intel/activity'
import type {
  SharedWatchInterest,
  SharedWatchRegistrar,
} from '../../api/honjin-intel/watch'
import type {
  RequestPriority,
} from '../../app/request-coordinator'
import type {
  BattleIntelSnapshot,
  FactionSearchMatch,
  PlayerReconSnapshot,
  PlayerSearchMatch,
} from '../../types'
import type {
  LiveWarEvidencePolicy,
} from '../../recommendations/live'
import {
  DEFAULT_BATTLE_INTEL_ASSESSMENT_POLICY,
} from '../../intel/battle-intel'
import {
  DEFAULT_CURRENT_USER_BATTLE_STATS_MAX_AGE_SECONDS,
} from '../../intel/current-user-battle-stats'
import {
  createIndexedDbSpyRoomIdentityStore,
  EMPTY_SPY_ROOM_IDENTITY_STATE,
} from '../../storage/spy-room-identity'
import type {
  SpyRoomIdentityState,
  SpyRoomIdentityStore,
} from '../../storage/spy-room-identity'
import {
  createIndexedDbHospitalWatchStore,
  EMPTY_HOSPITAL_WATCH_STATE,
} from '../../storage/hospital-watch'
import type {
  HospitalWatchState,
  HospitalWatchStore,
} from '../../storage/hospital-watch'
import {
  buildFactionSpyTargets,
  buildIndividualSpyTarget,
  createEmptySpyRoomView,
  expireSpyRoomStatus,
  restoreSpyRoomIdentities,
} from '../targets/live-spy'
import type {
  SpyRoomView,
  SpyTargetView,
  SpyWorkspace,
} from '../targets/live-spy'
import {
  applyWarTargetHealth,
  buildWarBoardView,
  createErrorWarBoardView,
  createLoadingWarBoardView,
  markWarBoardViewStale,
  selectWarLifeEnrichmentIds,
} from '../war/live-view'
import type {
  WarBoardView,
} from '../war/live-view'
import {
  buildHospitalView,
} from '../hospital/live-hospital'
import { buildTravelView } from '../travel/live-travel'
import { observePlayerTravel } from '../travel/observation-state'
import {
  refreshLiveTravelWorkspace,
  refreshTeamTravelTiming,
  type LiveTravelWorkspace,
  type TeamTravelTimingObservation,
} from '../travel/workspace'
import { createIndexedDbTravelObservationStore } from '../../storage/travel-observation'
import type { TravelObservationStore } from '../../storage/travel-observation'
import { createIndexedDbTeamSnapshotStore } from '../../storage/team-snapshot'
import type { TeamSnapshotState, TeamSnapshotStore } from '../../storage/team-snapshot'
import { createIndexedDbWarDismissalStore } from '../../storage/war-dismissal'
import type { WarDismissalStore } from '../../storage/war-dismissal'
import { buildTeamView, EMPTY_TEAM_VIEW, type TeamView } from '../team/live-team'
import AppShell from './AppShell'
import type { AppScreen } from './AppShell'
import { usePersonalTargets } from '../targets/usePersonalTargets'

const DEFAULT_ACTIVE_WAR_REFRESH_MS = 15_000
const MAX_INDIVIDUAL_RECON_TARGETS = 10
const SHARED_WATCH_TOUCH_INTERVAL_MS = 30 * 60 * 1000

const DEFAULT_LIVE_WAR_EVIDENCE_POLICY:
  LiveWarEvidencePolicy = {
    statusMaxAgeSeconds: 30,
    battleIntel:
      DEFAULT_BATTLE_INTEL_ASSESSMENT_POLICY,
  }

interface LiveAppShellProps {
  prewarSnapshotLoader?:()=>Promise<PrewarSnapshot|null>
  leadershipKey?: () => string
  connection: HonjinConnection
  runtime: HonjinRuntime
  onDisconnect: () => void
  evidencePolicy?: LiveWarEvidencePolicy
  refreshIntervalMs?: number
  now?: () => number
  spyIdentityStore?: SpyRoomIdentityStore
  hospitalWatchStore?: HospitalWatchStore
  travelObservationStore?: TravelObservationStore
  teamSnapshotStore?: TeamSnapshotStore
  warDismissalStore?: WarDismissalStore
  sharedTravelObservationLoader?: SharedTravelObservationLoader
  sharedActivitySummaryLoader?: SharedActivitySummaryLoader
  sharedWatchRegistrar?: SharedWatchRegistrar
}

interface IndividualRefreshResult {
  targets: readonly SpyTargetView[]
  message: string | null
}

function describeLiveError(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'Live data is unavailable.'
}

function createNoWarBoardView(
  observedAt: number | null,
): WarBoardView {
  return {
    phase: 'no-war',
    stale: false,
    message: null,
    war: null,
    targets: [],
    recommendations: [],
    observedAt,
  }
}

function emptyIntelSnapshot(
  callerPlayerId: number,
  observedAt: number,
): BattleIntelSnapshot {
  return {
    callerPlayerId,
    intel: [],
    observedAt,
  }
}

function uniquePlayerIds(
  playerIds: readonly number[],
): readonly number[] {
  return [
    ...new Set(
      playerIds.filter(
        (playerId) =>
          Number.isSafeInteger(playerId) &&
          playerId > 0,
      ),
    ),
  ].slice(0, MAX_INDIVIDUAL_RECON_TARGETS)
}

export default function LiveAppShell({
  leadershipKey,
  prewarSnapshotLoader,
  connection,
  runtime,
  onDisconnect,
  evidencePolicy =
    DEFAULT_LIVE_WAR_EVIDENCE_POLICY,
  refreshIntervalMs =
    DEFAULT_ACTIVE_WAR_REFRESH_MS,
  now = Date.now,
  spyIdentityStore,
  hospitalWatchStore,
  travelObservationStore,
  teamSnapshotStore,
  warDismissalStore,
  sharedTravelObservationLoader,
  sharedActivitySummaryLoader,
  sharedWatchRegistrar,
}: LiveAppShellProps) {
  const { view: personalTargets, tick: tickPersonalTargets, refresh: refreshPersonalTargets } = usePersonalTargets(runtime, connection.user.id, now)
  const identityStore = useMemo(
    () =>
      spyIdentityStore ??
      createIndexedDbSpyRoomIdentityStore(),
    [spyIdentityStore],
  )
  const watchStore = useMemo(
    () =>
      hospitalWatchStore ??
      createIndexedDbHospitalWatchStore(),
    [hospitalWatchStore],
  )
  const travelStore = useMemo(
    () => travelObservationStore ?? createIndexedDbTravelObservationStore(),
    [travelObservationStore],
  )
  const teamStore = useMemo(
    () => teamSnapshotStore ?? createIndexedDbTeamSnapshotStore(),
    [teamSnapshotStore],
  )
  const dismissalStore = useMemo(
    () => warDismissalStore ?? createIndexedDbWarDismissalStore(),
    [warDismissalStore],
  )
  const teamSnapshotRef = useRef<TeamSnapshotState | null>(null)
  const dismissedWarIdRef = useRef<number | null>(null)
  const travelObservationQueueRef = useRef<Promise<void>>(Promise.resolve())
  const sharedWatchTouchesRef = useRef(new Map<string, number>())
  const [travelWorkspace, setTravelWorkspace] = useState<LiveTravelWorkspace | null>(null)
  const [teamView, setTeamView] = useState<TeamView>(EMPTY_TEAM_VIEW)
  const [travelIncludeNonWar, setTravelIncludeNonWar] = useState(false)
  const [currentUserBattleStats, setCurrentUserBattleStats] = useState(
    connection.user.battleStatsCurrent,
  )
  const [currentUserBattleStatsTotal, setCurrentUserBattleStatsTotal] = useState(
    connection.user.battleStatsTotal,
  )
  const currentUser = useMemo(
    () => ({
      ...connection.user,
      battleStatsTotal: currentUserBattleStatsTotal,
      battleStatsCurrent: currentUserBattleStats,
    }),
    [
      connection.user,
      currentUserBattleStats,
      currentUserBattleStatsTotal,
    ],
  )
  const liveConnection = useMemo(
    () => ({
      ...connection,
      user: currentUser,
    }),
    [connection, currentUser],
  )
  const currentUserRef = useRef(currentUser)
  const [warBoard, setWarBoard] =
    useState<WarBoardView>(
      createLoadingWarBoardView,
    )
  const [warDismissalReady, setWarDismissalReady] =
    useState(false)
  const [warClearPending, setWarClearPending] =
    useState(false)
  const [spyRoom, setSpyRoom] =
    useState<SpyRoomView>(
      createEmptySpyRoomView,
    )
  const spyIdentitiesRef =
    useRef<SpyRoomIdentityState>(
      EMPTY_SPY_ROOM_IDENTITY_STATE,
    )
  const spyIdentityMutationVersion =
    useRef(0)
  const [spyIdentitiesReady, setSpyIdentitiesReady] =
    useState(false)
  const [visibleSpyWorkspace, setVisibleSpyWorkspace] =
    useState<SpyWorkspace | null>(null)
  const [visibleScreen, setVisibleScreen] =
    useState<AppScreen>('war')
  const [hospitalNow, setHospitalNow] =
    useState(() => Math.floor(now() / 1000))
  const [liveNow, setLiveNow] =
    useState(() => Math.floor(now() / 1000))
  const hospitalWatchRef =
    useRef<HospitalWatchState>(
      EMPTY_HOSPITAL_WATCH_STATE,
    )
  const hospitalWatchMutationVersion = useRef(0)
  const [hospitalWatchedIds, setHospitalWatchedIds] =
    useState<readonly number[]>([])
  const [hospitalMessage, setHospitalMessage] =
    useState<string | null>(null)
  const [pageVisible, setPageVisible] =
    useState(
      () =>
        typeof document === 'undefined' ||
        document.visibilityState !== 'hidden',
    )
  const persistSpyIdentities = useCallback(
    (next: SpyRoomIdentityState) => {
      spyIdentityMutationVersion.current += 1
      spyIdentitiesRef.current = next
      void identityStore
        .save(connection.user.id, next)
        .catch((error) => {
          setSpyRoom((current) => ({
            ...current,
            individualMessage:
              `Local Spy Room persistence unavailable: ${describeLiveError(
                error,
              )}`,
          }))
        })
    },
    [connection.user.id, identityStore],
  )


  useEffect(() => {
    let active = true
    setWarDismissalReady(false)

    void dismissalStore
      .load(connection.user.id)
      .then((warId) => {
        if (!active) return
        dismissedWarIdRef.current = warId
        setWarDismissalReady(true)
      })
      .catch(() => {
        if (!active) return
        dismissedWarIdRef.current = null
        setWarDismissalReady(true)
      })

    return () => {
      active = false
    }
  }, [connection.user.id, dismissalStore])

  useEffect(() => {
    let active = true
    const startingMutationVersion =
      spyIdentityMutationVersion.current
    void identityStore
      .load(connection.user.id)
      .then((identities) => {
        if (!active) {
          return
        }

        if (
          spyIdentityMutationVersion.current !==
          startingMutationVersion
        ) {
          setSpyIdentitiesReady(true)
          return
        }

        spyIdentitiesRef.current = identities
        setSpyRoom((current) =>
          restoreSpyRoomIdentities(
            current,
            identities,
          ),
        )
        setSpyIdentitiesReady(true)
      })
      .catch((error) => {
        if (!active) {
          return
        }

        setSpyIdentitiesReady(true)
        setSpyRoom((current) => ({
          ...current,
          individualMessage:
            `Saved Spy Room identities unavailable: ${describeLiveError(
              error,
            )}`,
        }))
      })

    return () => {
      active = false
    }
  }, [connection.user.id, identityStore])

  useEffect(() => {
    let active = true
    const startingMutationVersion =
      hospitalWatchMutationVersion.current

    void watchStore
      .load(connection.user.id)
      .then((state) => {
        if (!active) {
          return
        }

        if (
          hospitalWatchMutationVersion.current !==
          startingMutationVersion
        ) {
          return
        }

        hospitalWatchRef.current = state
        setHospitalWatchedIds(
          state.watchedPlayerIds,
        )
        setHospitalMessage(null)
      })
      .catch((error) => {
        if (!active) {
          return
        }

        setHospitalMessage(
          `Saved Hospital watch state unavailable: ${describeLiveError(
            error,
          )}`,
        )
      })

    return () => {
      active = false
    }
  }, [connection.user.id, watchStore])

  useEffect(() => {
    let active = true

    void teamStore
      .load(
        connection.user.id,
        connection.user.faction.id,
      )
      .then((snapshot) => {
        if (!active || snapshot === null) {
          return
        }

        teamSnapshotRef.current = snapshot
        setTeamView(
          buildTeamView(
            snapshot.roster,
            Math.floor(now() / 1000),
            snapshot.battleIntel,
            new Map(),
            {
              stale: true,
              message: 'Showing the last saved Team snapshot until live refresh completes.',
            },
          ),
        )
      })
      .catch((error) => {
        if (!active) {
          return
        }

        setTeamView((current) => ({
          ...current,
          message: `Saved Team snapshot unavailable: ${describeLiveError(error)}`,
        }))
      })

    return () => {
      active = false
    }
  }, [
    connection.user.faction.id,
    connection.user.id,
    now,
    teamStore,
  ])

  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }

    const handleVisibility = () =>
      setPageVisible(
        document.visibilityState !== 'hidden',
      )

    document.addEventListener(
      'visibilitychange',
      handleVisibility,
    )

    return () =>
      document.removeEventListener(
        'visibilitychange',
        handleVisibility,
      )
  }, [])

  useEffect(() => {
    if (!pageVisible) {
      return
    }

    let active = true
    let refreshRunning = false

    const refresh = async () => {
      if (refreshRunning) {
        return
      }

      refreshRunning = true

      try {
        const stats = await runtime.loadCurrentUserBattleStats(
          warBoard.war?.status === 'active'
            ? 'active-war'
            : 'optional',
        )

        if (!active) {
          return
        }

        setCurrentUserBattleStats(stats)
        setCurrentUserBattleStatsTotal(stats.total)
      } catch {
        if (!active) {
          return
        }

        setCurrentUserBattleStats((current) => {
          if (!current) {
            return current
          }

          const ageSeconds =
            Math.floor(now() / 1000) - current.observedAt

          return ageSeconds >
            DEFAULT_CURRENT_USER_BATTLE_STATS_MAX_AGE_SECONDS
            ? undefined
            : current
        })
      } finally {
        refreshRunning = false
      }
    }

    void refresh()
    const intervalId = window.setInterval(
      () => void refresh(),
      Math.max(1_000, refreshIntervalMs),
    )

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [
    now,
    pageVisible,
    refreshIntervalMs,
    runtime,
    warBoard.war?.status,
  ])

  useEffect(() => {
    if (visibleScreen !== 'hospital') {
      return
    }

    const updateClock = () =>
      setHospitalNow(
        Math.floor(now() / 1000),
      )

    updateClock()
    const intervalId = window.setInterval(
      updateClock,
      1_000,
    )

    return () =>
      window.clearInterval(intervalId)
  }, [now, visibleScreen])

  useEffect(() => {
    const intervalId = window.setInterval(
      () => {
        tickPersonalTargets()
        setLiveNow(Math.floor(now() / 1000))
        setSpyRoom((current) =>
          expireSpyRoomStatus(
            current,
            Math.floor(now() / 1000),
            evidencePolicy.statusMaxAgeSeconds,
          ),
        )
      },
      1_000,
    )

    return () =>
      window.clearInterval(intervalId)
  }, [
    evidencePolicy.statusMaxAgeSeconds,
    now,
    tickPersonalTargets,
  ])

  useEffect(() => {
    if (!warDismissalReady) return

    let active = true
    let refreshRunning = false

    async function refresh() {
      if (refreshRunning) {
        return
      }

      refreshRunning = true

      try {
        const snapshot =
          await runtime.loadWarBoardSnapshot(
            connection.user.faction.id,
          )

        if (!active) {
          return
        }

        if (
          snapshot.war?.status === 'ended' &&
          snapshot.war.warId === dismissedWarIdRef.current
        ) {
          setWarBoard(
            createNoWarBoardView(snapshot.war.observedAt),
          )
          return
        }

        if (
          snapshot.war === null ||
          snapshot.enemyRoster === null
        ) {
          setWarBoard(
            createNoWarBoardView(
              snapshot.war?.observedAt ?? null,
            ),
          )
          return
        }

        const observedAt = Math.floor(
          now() / 1000,
        )
        let intel = emptyIntelSnapshot(
          connection.user.id,
          observedAt,
        )
        let intelMessage: string | null = null

        if (
          connection.ffscouter.status ===
          'registered'
        ) {
          try {
            intel =
              await runtime.loadBattleIntel(
                connection.user.id,
                snapshot.enemyRoster.members.map(
                  (member) => member.id,
                ),
                'active-war',
              )
          } catch (error) {
            intelMessage =
              `Battle intel unavailable: ${describeLiveError(
                error,
              )}`
          }
        } else {
          intelMessage =
            'Battle intel is not currently enabled. Live Torn status remains available.'
        }

        if (!active) {
          return
        }


        if (
          snapshot.war.status === 'ended' &&
          snapshot.war.warId === dismissedWarIdRef.current
        ) {
          setWarBoard(
            createNoWarBoardView(snapshot.war.observedAt),
          )
          return
        }

        const nextView = buildWarBoardView(
          currentUserRef.current,
          snapshot,
          intel,
          observedAt,
          evidencePolicy,
        )

        setWarBoard(
          intelMessage
            ? {
                ...nextView,
                message: intelMessage,
              }
            : nextView,
        )
      } catch (error) {
        if (!active) {
          return
        }

        const message =
          describeLiveError(error)

        setWarBoard((current) =>
          current.phase === 'ready'
            ? markWarBoardViewStale(
                current,
                message,
              )
            : createErrorWarBoardView(
                message,
              ),
        )
      } finally {
        refreshRunning = false
      }
    }

    void refresh()

    const intervalId = window.setInterval(
      () => void refresh(),
      Math.max(1_000, refreshIntervalMs),
    )

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [
    connection.ffscouter.status,
    connection.user,
    evidencePolicy,
    now,
    refreshIntervalMs,
    warDismissalReady,
    runtime,
  ])

  const warStatusObservedAt =
    warBoard.phase === 'ready'
      ? warBoard.targets[0]?.statusObservedAt ??
        warBoard.observedAt
      : null
  const warLifePlayerIdsKey =
    selectWarLifeEnrichmentIds(warBoard).join(',')
  const activeWarLifeWarId =
    warBoard.phase === 'ready' &&
    warBoard.war?.status === 'active'
      ? warBoard.war.warId
      : null
  const warLifeWorkspaceVisible =
    visibleScreen === 'war' ||
    (visibleScreen === 'targets' &&
      visibleSpyWorkspace === null)

  useEffect(() => {
    if (
      !pageVisible ||
      !warLifeWorkspaceVisible ||
      activeWarLifeWarId === null ||
      warStatusObservedAt === null ||
      warLifePlayerIdsKey === ''
    ) {
      return
    }

    const playerIds = warLifePlayerIdsKey
      .split(',')
      .map(Number)
    let active = true
    const warId = activeWarLifeWarId

    for (const playerId of playerIds) {
      void Promise.resolve(
        runtime.loadPlayerRecon(
          playerId,
          'optional',
        ),
      ).then((recon) => {
        const health = recon?.health ?? null
        if (!active || health === null) {
          return
        }

        setWarBoard((current) => {
          if (
            current.phase !== 'ready' ||
            current.war?.warId !== warId
          ) {
            return current
          }

          return applyWarTargetHealth(
            current,
            playerId,
            health,
          )
        })
      }).catch(() => {
        // LIFE is optional war enrichment; core war status must remain usable.
      })
    }

    return () => {
      active = false
    }
  }, [
    activeWarLifeWarId,
    pageVisible,
    runtime,
    warLifePlayerIdsKey,
    warLifeWorkspaceVisible,
    warStatusObservedAt,
  ])

  useEffect(() => {
    if (
      warBoard.phase !== 'ready' ||
      warBoard.war === null ||
      (visibleScreen === 'travel' && pageVisible)
    ) {
      return
    }

    const samples = warBoard.targets.map((target) => ({
      playerId: target.id,
      sample: {
        state: target.state,
        description: target.travelDescription ?? null,
        planeImageType: target.planeImageType ?? null,
        statusUntil: target.statusUntil ?? null,
        lastActionAt: target.lastActionAt ?? null,
        observedAt: target.statusObservedAt,
      },
    }))

    travelObservationQueueRef.current = travelObservationQueueRef.current
      .then(async () => {
        for (const item of samples) {
          const previous = await travelStore.load(
            connection.user.id,
            item.playerId,
          )
          const next = observePlayerTravel({
            state: previous,
            sample: item.sample,
          })
          await travelStore.save(
            connection.user.id,
            next,
          )
        }
      })
      .catch(() => {
        // Local observation persistence must not break the live war shell.
      })
  }, [
    connection.user.id,
    pageVisible,
    travelStore,
    visibleScreen,
    warBoard,
  ])

  const loadBattleIntel = useCallback(
    async (
      playerIds: readonly number[],
      priority: RequestPriority,
      unavailableMessage: string,
    ) => {
      const observedAt = Math.floor(
        now() / 1000,
      )
      let intel = emptyIntelSnapshot(
        connection.user.id,
        observedAt,
      )
      let message: string | null = null

      if (
        connection.ffscouter.status ===
        'registered'
      ) {
        try {
          intel = await runtime.loadBattleIntel(
            connection.user.id,
            playerIds,
            priority,
          )
        } catch (error) {
          message =
            `Battle intel unavailable: ${describeLiveError(
              error,
            )}`
        }
      } else {
        message = unavailableMessage
      }

      return {
        intel,
        message,
        observedAt,
      }
    },
    [
      connection.ffscouter.status,
      connection.user.id,
      now,
      runtime,
    ],
  )

  const touchSharedWatchInterest = useCallback(
    (interest: SharedWatchInterest) => {
      if (!sharedWatchRegistrar) return

      const touchedAt = now()
      const duePlayers = (interest.players ?? []).filter((player) => {
        const key = `player:${player.playerId}`
        const previous = sharedWatchTouchesRef.current.get(key)
        if (previous !== undefined && touchedAt - previous < SHARED_WATCH_TOUCH_INTERVAL_MS) return false
        sharedWatchTouchesRef.current.set(key, touchedAt)
        return true
      })
      const dueFactionIds = (interest.factionIds ?? []).filter((factionId) => {
        const key = `faction:${factionId}`
        const previous = sharedWatchTouchesRef.current.get(key)
        if (previous !== undefined && touchedAt - previous < SHARED_WATCH_TOUCH_INTERVAL_MS) return false
        sharedWatchTouchesRef.current.set(key, touchedAt)
        return true
      })

      if (duePlayers.length === 0 && dueFactionIds.length === 0) return

      void sharedWatchRegistrar({
        players: duePlayers,
        factionIds: dueFactionIds,
      }).catch(() => {
        // Shared persistence is best-effort and must never break local Spy Room use.
      })
    },
    [now, sharedWatchRegistrar],
  )

  const watchedWarEnemyFactionId =
    warBoard.phase === 'ready' && warBoard.war !== null
      ? warBoard.war.enemyFaction.id
      : null
  const watchedWarStatus =
    warBoard.phase === 'ready' && warBoard.war !== null
      ? warBoard.war.status
      : null

  useEffect(() => {
    if (
      watchedWarEnemyFactionId === null ||
      (watchedWarStatus !== 'scheduled' &&
        watchedWarStatus !== 'active')
    ) {
      return
    }

    const renew = () =>
      touchSharedWatchInterest({
        factionIds: [watchedWarEnemyFactionId],
      })

    renew()
    const intervalId = window.setInterval(
      renew,
      SHARED_WATCH_TOUCH_INTERVAL_MS,
    )

    return () => window.clearInterval(intervalId)
  }, [
    touchSharedWatchInterest,
    watchedWarEnemyFactionId,
    watchedWarStatus,
  ])

  useEffect(() => {
    if (!spyIdentitiesReady) return

    const identities = spyIdentitiesRef.current
    touchSharedWatchInterest({
      players: identities.individualPlayerIds.map((playerId) => ({
        playerId,
        factionId: null,
      })),
      factionIds: identities.factionId === null ? [] : [identities.factionId],
    })
  }, [spyIdentitiesReady, touchSharedWatchInterest])

  const fetchIndividualTargets = useCallback(
    async (
      playerIds: readonly number[],
      priority: RequestPriority,
    ): Promise<IndividualRefreshResult> => {
      const ids = uniquePlayerIds(playerIds)
      const settled = await Promise.all(
        ids.map(async (playerId) => {
          try {
            const recon =
              await runtime.loadPlayerRecon(
                playerId,
                priority,
              )

            return {
              playerId,
              recon,
              error: null,
            }
          } catch (error) {
            return {
              playerId,
              recon: null,
              error,
            }
          }
        }),
      )
      const successful = settled.filter(
        (
          item,
        ): item is {
          playerId: number
          recon: PlayerReconSnapshot
          error: null
        } => item.recon !== null,
      )
      const failed = settled.filter(
        (item) => item.recon === null,
      )

      touchSharedWatchInterest({
        players: successful.map((item) => ({
          playerId: item.playerId,
          factionId: item.recon.factionId,
        })),
      })

      const intelResult =
        await loadBattleIntel(
          successful.map(
            (item) => item.playerId,
          ),
          priority,
          'Battle intel is not currently enabled. Live Torn status remains available.',
        )
      const targets = successful.map(
        (item) =>
          buildIndividualSpyTarget(
            currentUserRef.current,
            item.recon,
            intelResult.intel,
            intelResult.observedAt,
            evidencePolicy,
          ),
      )
      let message = intelResult.message

      if (failed.length > 0) {
        const firstError = failed[0]?.error
        const failureMessage =
          failed.length === ids.length
            ? `Player recon unavailable: ${describeLiveError(
                firstError,
              )}`
            : `${failed.length} saved player recon target${
                failed.length === 1 ? '' : 's'
              } could not be refreshed.`

        message = message
          ? `${failureMessage} ${message}`
          : failureMessage
      }

      return {
        targets,
        message,
      }
    },
    [
      evidencePolicy,
      loadBattleIntel,
      runtime,
      touchSharedWatchInterest,
    ],
  )

  const refreshSavedIndividuals = useCallback(
    async (
      playerIds: readonly number[],
      priority: RequestPriority,
      announce: boolean,
    ) => {
      const ids = uniquePlayerIds(playerIds)

      if (ids.length === 0) {
        return
      }

      if (announce) {
        setSpyRoom((current) => ({
          ...current,
          individualMessage:
            'Refreshing saved player recon…',
        }))
      }

      const result =
        await fetchIndividualTargets(
          ids,
          priority,
        )
      const refreshedById = new Map(
        result.targets.map((target) => [
          target.id,
          target,
        ]),
      )

      setSpyRoom((current) => ({
        ...current,
        individualTargets:
          current.individualTargets.map(
            (target) =>
              refreshedById.get(
                target.id,
              ) ?? target,
          ),
        individualMessage: result.message,
      }))
    },
    [fetchIndividualTargets],
  )

  async function loadIndividualRecon(
    playerId: number,
  ) {
    const identities = spyIdentitiesRef.current
    const alreadySaved =
      identities.individualPlayerIds.includes(
        playerId,
      )

    if (
      !alreadySaved &&
      identities.individualPlayerIds.length >=
        MAX_INDIVIDUAL_RECON_TARGETS
    ) {
      setSpyRoom((current) => ({
        ...current,
        individualMessage:
          'Individual Spy Room is limited to 10 players. Remove one before adding another.',
      }))
      return
    }

    setSpyRoom((current) => ({
      ...current,
      individualMessage:
        'Loading live player recon…',
    }))

    const result =
      await fetchIndividualTargets(
        [playerId],
        'explicit',
      )
    const target = result.targets[0]

    if (!target) {
      setSpyRoom((current) => ({
        ...current,
        individualMessage:
          result.message ??
          'Player recon unavailable.',
      }))
      return
    }

    setSpyRoom((current) => ({
      ...current,
      individualTargets: [
        target,
        ...current.individualTargets.filter(
          (item) => item.id !== target.id,
        ),
      ],
      individualMessage: result.message,
      playerSearch: {
        ...current.playerSearch,
        phase: 'idle',
        results: [],
        message: null,
      },
    }))

    if (!alreadySaved) {
      persistSpyIdentities({
        ...identities,
        individualPlayerIds: [
          playerId,
          ...identities.individualPlayerIds,
        ].slice(
          0,
          MAX_INDIVIDUAL_RECON_TARGETS,
        ),
      })
    }
  }

  async function handlePlayerSearch(
    query: string,
  ) {
    const value = query.trim()

    if (/^\d+$/.test(value)) {
      await loadIndividualRecon(Number(value))
      return
    }

    setSpyRoom((current) => ({
      ...current,
      playerSearch: {
        phase: 'loading',
        query: value,
        results: [],
        message: null,
      },
    }))

    try {
      const results =
        await runtime.searchPlayers(value)

      setSpyRoom((current) => ({
        ...current,
        playerSearch: {
          phase: 'ready',
          query: value,
          results,
          message:
            results.length === 0
              ? 'No matching Torn players found.'
              : null,
        },
      }))
    } catch (error) {
      setSpyRoom((current) => ({
        ...current,
        playerSearch: {
          phase: 'error',
          query: value,
          results: [],
          message:
            `Player search unavailable: ${describeLiveError(
              error,
            )}`,
        },
      }))
    }
  }

  const loadFactionRecon = useCallback(
    async (
      factionId: number,
      knownMatch: FactionSearchMatch | undefined,
      priority: RequestPriority,
      persistOnSuccess: boolean,
      announce: boolean,
    ) => {
      if (announce) {
        setSpyRoom((current) => ({
          ...current,
          factionSearch: {
            ...current.factionSearch,
            phase: 'loading',
            message: null,
          },
          factionWorkspace:
            current.factionWorkspace
              ? {
                  ...current.factionWorkspace,
                  message:
                    'Refreshing live faction recon…',
                }
              : current.factionWorkspace,
        }))
      }

      try {
        const [faction, roster] =
          await Promise.all([
            knownMatch
              ? Promise.resolve({
                  id: knownMatch.id,
                  name: knownMatch.name,
                })
              : runtime.loadFactionIdentity(
                  factionId,
                  priority,
                ),
            runtime.loadFactionRoster(
              factionId,
              priority,
            ),
          ])
        const intelResult =
          await loadBattleIntel(
            roster.members.map(
              (member) => member.id,
            ),
            priority,
            'Battle intel is not currently enabled. Live Torn roster status remains available.',
          )
        const targets =
          buildFactionSpyTargets(
            currentUserRef.current,
            roster,
            intelResult.intel,
            intelResult.observedAt,
            evidencePolicy,
          )

        setSpyRoom((current) => ({
          ...current,
          factionWorkspace: {
            faction,
            targets,
            observedAt: roster.observedAt,
            message: intelResult.message,
          },
          factionSearch: {
            ...current.factionSearch,
            phase: 'idle',
            results: [],
            message: null,
          },
        }))

        touchSharedWatchInterest({ factionIds: [factionId] })

        if (persistOnSuccess) {
          persistSpyIdentities({
            ...spyIdentitiesRef.current,
            factionId,
          })
        }
      } catch (error) {
        const message =
          `Faction recon unavailable: ${describeLiveError(
            error,
          )}`

        setSpyRoom((current) => ({
          ...current,
          factionWorkspace:
            current.factionWorkspace
              ? {
                  ...current.factionWorkspace,
                  message,
                }
              : current.factionWorkspace,
          factionSearch: announce
            ? {
                ...current.factionSearch,
                phase: 'error',
                message,
              }
            : current.factionSearch,
        }))
      }
    },
    [
      evidencePolicy,
      loadBattleIntel,
      persistSpyIdentities,
      runtime,
      touchSharedWatchInterest,
    ],
  )

  async function handleFactionSearch(
    query: string,
  ) {
    const value = query.trim()

    if (/^\d+$/.test(value)) {
      await loadFactionRecon(
        Number(value),
        undefined,
        'explicit',
        true,
        true,
      )
      return
    }

    setSpyRoom((current) => ({
      ...current,
      factionSearch: {
        phase: 'loading',
        query: value,
        results: [],
        message: null,
      },
    }))

    try {
      const results =
        await runtime.searchFactions(value)

      setSpyRoom((current) => ({
        ...current,
        factionSearch: {
          phase: 'ready',
          query: value,
          results,
          message:
            results.length === 0
              ? 'No matching Torn factions found.'
              : null,
        },
      }))
    } catch (error) {
      setSpyRoom((current) => ({
        ...current,
        factionSearch: {
          phase: 'error',
          query: value,
          results: [],
          message:
            `Faction search unavailable: ${describeLiveError(
              error,
            )}`,
        },
      }))
    }
  }

  function handlePlayerSelect(
    match: PlayerSearchMatch,
  ) {
    void loadIndividualRecon(match.id)
  }

  function handlePlayerRemove(
    playerId: number,
  ) {
    setSpyRoom((current) => ({
      ...current,
      individualTargets:
        current.individualTargets.filter(
          (target) => target.id !== playerId,
        ),
      individualMessage: null,
    }))
    const identities = spyIdentitiesRef.current
    persistSpyIdentities({
      ...identities,
      individualPlayerIds:
        identities.individualPlayerIds.filter(
          (id) => id !== playerId,
        ),
    })
  }

  function handlePlayersRemoveAll() {
    setSpyRoom((current) => ({
      ...current,
      individualTargets: [],
      individualMessage: null,
    }))
    persistSpyIdentities({
      ...spyIdentitiesRef.current,
      individualPlayerIds: [],
    })
  }

  function handleFactionRemove() {
    setSpyRoom((current) => ({
      ...current,
      factionWorkspace: null,
    }))
    setVisibleSpyWorkspace((current) => current === 'faction' ? null : current)
    persistSpyIdentities({
      ...spyIdentitiesRef.current,
      factionId: null,
    })
  }

  function handleFactionSelect(
    match: FactionSearchMatch,
  ) {
    void loadFactionRecon(
      match.id,
      match,
      'explicit',
      true,
      true,
    )
  }

  const refreshVisibleSpyWorkspace = useCallback(
    (
      workspace: SpyWorkspace,
      priority: RequestPriority,
      announce: boolean,
    ) => {
      const identities =
        spyIdentitiesRef.current

      if (workspace === 'individual') {
        void refreshSavedIndividuals(
          identities.individualPlayerIds,
          priority,
          announce,
        )
        return
      }

      if (identities.factionId !== null) {
        void loadFactionRecon(
          identities.factionId,
          undefined,
          priority,
          false,
          announce,
        )
      }
    },
    [
      loadFactionRecon,
      refreshSavedIndividuals,
    ],
  )

  useEffect(() => {
    if (
      !spyIdentitiesReady ||
      !pageVisible ||
      visibleSpyWorkspace === null
    ) {
      return
    }

    refreshVisibleSpyWorkspace(
      visibleSpyWorkspace,
      'visible-spy',
      false,
    )
  }, [
    pageVisible,
    refreshVisibleSpyWorkspace,
    spyIdentitiesReady,
    visibleSpyWorkspace,
  ])

  useEffect(() => {
    if (
      !spyIdentitiesReady ||
      !pageVisible ||
      visibleScreen !== 'hospital'
    ) {
      return
    }

    const identities = spyIdentitiesRef.current
    void refreshSavedIndividuals(
      identities.individualPlayerIds,
      'visible-spy',
      false,
    )

    if (identities.factionId !== null) {
      void loadFactionRecon(
        identities.factionId,
        undefined,
        'visible-spy',
        false,
        false,
      )
    }
  }, [
    loadFactionRecon,
    pageVisible,
    refreshSavedIndividuals,
    spyIdentitiesReady,
    visibleScreen,
  ])

  useEffect(() => {
    if (
      !spyIdentitiesReady ||
      !pageVisible ||
      visibleSpyWorkspace === null
    ) {
      return
    }

    const intervalId = window.setInterval(
      () =>
        refreshVisibleSpyWorkspace(
          visibleSpyWorkspace,
          'visible-spy',
          false,
        ),
      Math.max(1_000, refreshIntervalMs),
    )

    return () => window.clearInterval(intervalId)
  }, [
    pageVisible,
    refreshIntervalMs,
    refreshVisibleSpyWorkspace,
    spyIdentitiesReady,
    visibleSpyWorkspace,
  ])

  useEffect(() => {
    if (
      !spyIdentitiesReady ||
      !pageVisible ||
      visibleScreen !== 'hospital'
    ) {
      return
    }

    const refreshHospitalIntel = () => {
      const identities = spyIdentitiesRef.current
      void refreshSavedIndividuals(
        identities.individualPlayerIds,
        'visible-spy',
        false,
      )

      if (identities.factionId !== null) {
        void loadFactionRecon(
          identities.factionId,
          undefined,
          'visible-spy',
          false,
          false,
        )
      }
    }

    const intervalId = window.setInterval(
      refreshHospitalIntel,
      Math.max(1_000, refreshIntervalMs),
    )

    return () => window.clearInterval(intervalId)
  }, [
    loadFactionRecon,
    pageVisible,
    refreshIntervalMs,
    refreshSavedIndividuals,
    spyIdentitiesReady,
    visibleScreen,
  ])

  const handleSpyWorkspaceChange = useCallback(
    (workspace: SpyWorkspace | null) => {
      setVisibleSpyWorkspace(workspace)
    },
    [],
  )

  function handleSpyRefresh(
    workspace: SpyWorkspace,
  ) {
    refreshVisibleSpyWorkspace(
      workspace,
      'explicit',
      true,
    )
  }

  const handleClearWar = useCallback(() => {
    const war =
      warBoard.phase === 'ready'
        ? warBoard.war
        : null

    if (
      war === null ||
      war.status !== 'ended' ||
      warClearPending
    ) {
      return
    }

    setWarClearPending(true)
    void dismissalStore
      .save(connection.user.id, war.warId)
      .then(() => {
        dismissedWarIdRef.current = war.warId
        setWarBoard(
          createNoWarBoardView(war.observedAt),
        )
      })
      .catch((error) => {
        setWarBoard((current) =>
          current.phase === 'ready' &&
          current.war?.warId === war.warId
            ? {
                ...current,
                message: `War could not be cleared: ${describeLiveError(error)}`,
              }
            : current,
        )
      })
      .finally(() => setWarClearPending(false))
  }, [
    connection.user.id,
    dismissalStore,
    warBoard,
    warClearPending,
  ])

  useEffect(() => {
    if (
      !spyIdentitiesReady ||
      !pageVisible ||
      visibleScreen !== 'travel'
    ) {
      return
    }

    const refreshTravelIntel = () => {
      const identities = spyIdentitiesRef.current
      void refreshSavedIndividuals(
        identities.individualPlayerIds,
        'visible-spy',
        false,
      )

      if (identities.factionId !== null) {
        void loadFactionRecon(
          identities.factionId,
          undefined,
          'visible-spy',
          false,
          false,
        )
      }
    }

    refreshTravelIntel()
    const intervalId = window.setInterval(
      refreshTravelIntel,
      Math.max(1_000, refreshIntervalMs),
    )

    return () => window.clearInterval(intervalId)
  }, [
    loadFactionRecon,
    pageVisible,
    refreshIntervalMs,
    refreshSavedIndividuals,
    spyIdentitiesReady,
    visibleScreen,
  ])

  useEffect(() => {
    if (visibleScreen !== 'travel' || !pageVisible) return
    let active = true

    const refresh = async () => {
      const view = buildTravelView({
        war: warBoard,
        individualTargets: spyRoom.individualTargets,
        factionTargets: spyRoom.factionWorkspace?.targets ?? [],
        includeNonWar: travelIncludeNonWar,
        includeNonTravel: true,
      })
      try {
        let sharedMessage: string | null = null
        let sharedObservations: Awaited<ReturnType<SharedTravelObservationLoader>> | undefined

        if (sharedTravelObservationLoader && view.targets.length > 0) {
          try {
            sharedObservations = await sharedTravelObservationLoader(
              view.targets.map((target) => target.id),
            )
          } catch (error) {
            sharedMessage = `Shared travel observations unavailable: ${describeLiveError(error)}`
          }
        }

        const next = await refreshLiveTravelWorkspace({
          userId: connection.user.id,
          view,
          runtime,
          store: travelStore,
          sharedObservations,
        })
        if (active) {
          setTravelWorkspace(
            sharedMessage === null
              ? next
              : {
                  ...next,
                  message: next.message
                    ? `${next.message} ${sharedMessage}`
                    : sharedMessage,
                },
          )
        }
      } catch (error) {
        if (active) {
          setTravelWorkspace({
            activeWar: view.activeWar,
            warTargetsOnly: view.warTargetsOnly,
            targets: [],
            message: `Travel observations unavailable: ${describeLiveError(error)}`,
          })
        }
      }
    }

    void refresh()
    const intervalId = window.setInterval(() => void refresh(), Math.max(1_000, refreshIntervalMs))
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [
    connection.user.id, pageVisible, refreshIntervalMs, runtime, sharedTravelObservationLoader, spyRoom,
    travelIncludeNonWar, travelStore, visibleScreen, warBoard,
  ])

  useEffect(() => {
    if (visibleScreen !== 'team' || !pageVisible) return

    let active = true
    let refreshRunning = false

    const refresh = async () => {
      if (refreshRunning) return
      refreshRunning = true
      setTeamView((current) =>
        current.members.length > 0
          ? current
          : { ...current, phase: 'loading', message: null },
      )

      try {
        const roster = await runtime.loadFactionRoster(
          connection.user.faction.id,
          'explicit',
        )
        if (!active) return

        let battleIntel = teamSnapshotRef.current?.battleIntel ?? null
        let message: string | null = null

        if (connection.ffscouter.status === 'registered') {
          try {
            battleIntel = await runtime.loadBattleIntel(
              connection.user.id,
              roster.members.map((member) => member.id),
              'explicit',
            )
          } catch (error) {
            message = `Team battle estimates unavailable: ${describeLiveError(error)}`
          }
        } else {
          message = 'Team battle estimates are using saved data where available until FFScouter reconnects.'
        }

        let travelTiming: ReadonlyMap<number, TeamTravelTimingObservation> = new Map()
        let sharedTeamTravel: Awaited<ReturnType<SharedTravelObservationLoader>> | undefined

        if (sharedTravelObservationLoader) {
          const travellingIds = roster.members
            .filter((member) => member.status.state === 'travelling')
            .map((member) => member.id)

          if (travellingIds.length > 0) {
            try {
              sharedTeamTravel = await sharedTravelObservationLoader(
                travellingIds,
              )
            } catch (error) {
              const sharedMessage = `Shared Team travel observations unavailable: ${describeLiveError(error)}`
              message = message === null ? sharedMessage : `${message} ${sharedMessage}`
            }
          }
        }

        try {
          travelTiming = await refreshTeamTravelTiming({
            userId: connection.user.id,
            roster,
            store: travelStore,
            sharedObservations: sharedTeamTravel,
          })
        } catch (error) {
          const travelMessage = `Team travel timing unavailable: ${describeLiveError(error)}`
          message = message === null ? travelMessage : `${message} ${travelMessage}`
        }
        if (!active) return

        const snapshot: TeamSnapshotState = {
          factionId: connection.user.faction.id,
          roster,
          battleIntel,
          savedAt: Math.floor(now() / 1000),
        }
        teamSnapshotRef.current = snapshot
        setTeamView(
          buildTeamView(
            roster,
            Math.floor(now() / 1000),
            battleIntel,
            travelTiming,
            { message },
          ),
        )

        void teamStore.save(connection.user.id, snapshot).catch((error) => {
          if (!active) return
          setTeamView((current) => ({
            ...current,
            message: [
              current.message,
              `Team local persistence unavailable: ${describeLiveError(error)}`,
            ]
              .filter(Boolean)
              .join(' '),
          }))
        })
      } catch (error) {
        if (active) {
          const message = `Team roster unavailable: ${describeLiveError(error)}`
          setTeamView((current) =>
            current.members.length > 0
              ? { ...current, stale: true, message }
              : { ...EMPTY_TEAM_VIEW, phase: 'error', message },
          )
        }
      } finally {
        refreshRunning = false
      }
    }

    void refresh()
    const intervalId = window.setInterval(
      () => void refresh(),
      Math.max(1_000, refreshIntervalMs),
    )

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [
    connection.ffscouter.status,
    connection.user.faction.id,
    connection.user.id,
    now,
    pageVisible,
    refreshIntervalMs,
    runtime,
    sharedTravelObservationLoader,
    teamStore,
    travelStore,
    visibleScreen,
  ])


  const handleScreenChange = useCallback(
    (screen: AppScreen) => {
      setVisibleScreen(screen)
    },
    [],
  )


  const hospitalView = useMemo(() => {
    const view = buildHospitalView(
      warBoard,
      spyRoom,
      new Set(hospitalWatchedIds),
    )

    return {
      ...view,
      message: hospitalMessage,
    }
  }, [
    hospitalMessage,
    hospitalWatchedIds,
    spyRoom,
    warBoard,
  ])

  const prewarLoader=useCallback((signal?:AbortSignal)=>
    loadLinkedPrewarInput(runtime,connection.user.id,signal),[runtime,connection.user.id])

  return (
    <AppShell
      prewarSnapshotLoader={prewarSnapshotLoader}
      prewarLoader={prewarLoader}
      leadershipKey={leadershipKey}
      personalTargets={personalTargets}
      onRefreshPersonalTargets={refreshPersonalTargets}
      connection={liveConnection}
      onDisconnect={onDisconnect}
      warBoard={warBoard}
      onClearWar={handleClearWar}
      warClearPending={warClearPending}
      spyRoom={spyRoom}
      onSpyPlayerSearch={handlePlayerSearch}
      onSpyPlayerSelect={handlePlayerSelect}
      onSpyPlayerRemove={handlePlayerRemove}
      onSpyPlayersRemoveAll={handlePlayersRemoveAll}
      onSpyFactionSearch={handleFactionSearch}
      onSpyFactionSelect={handleFactionSelect}
      onSpyFactionRemove={handleFactionRemove}
      onSpyWorkspaceChange={
        handleSpyWorkspaceChange
      }
      onSpyRefresh={handleSpyRefresh}
      hospitalView={hospitalView}
      hospitalNow={hospitalNow}
      liveNow={liveNow}
      travelWorkspace={travelWorkspace}
      teamView={teamView}
      travelIncludeNonWar={travelIncludeNonWar}
      onTravelIncludeNonWarChange={setTravelIncludeNonWar}
      onScreenChange={handleScreenChange}
      activitySummaryLoader={sharedActivitySummaryLoader}
    />
  )
}
