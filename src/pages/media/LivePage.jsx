import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as AntApp, Alert, Button, Form, Input, Skeleton, Tooltip } from "antd";
import { CircleDot, Eye, Radio, RadioTower, Square, TriangleAlert } from "lucide-react";
import {
  useCreateLiveRoomMutation,
  useEndBroadcastMutation,
  useGetLiveRoomQuery,
  useGetStudioStatusQuery,
  useUpdateStudioDetailsMutation,
} from "../../api/mediaApi";
import { useGetProfileQuery } from "../../api/authApi";
import ImageUpload from "../../components/ui/ImageUpload";
import PageHeader from "../../components/ui/PageHeader";
import { ErrorState, PageLoader } from "../../components/ui/States";
import StatusBadge from "../../components/ui/StatusBadge";
import Surface from "../../components/ui/Surface";
import { useAction } from "../../hooks/useAction";
import { useS3Upload } from "../../hooks/useS3Upload";

// The 100ms SDK is very large; only load it when the admin actually enters the studio.
const HMSPrebuilt = lazy(() => import("@100mslive/roomkit-react").then((m) => ({ default: m.HMSPrebuilt })));

const TAB_CHANNEL = "preach-radio-live-studio";
/** A recording should have started by now if the 100ms template records automatically. */
const RECORDING_GRACE_MS = 90_000;

/** Re-renders every second (live timer, rejoin countdown). */
const useNow = (enabled) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [enabled]);
  return now;
};

const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
};

/**
 * Another tab of this browser is in the studio? (Two host tabs would mean two host peers.)
 * Answers within ~300 ms via BroadcastChannel; older browsers just say "no".
 */
const useStudioTabs = (inStudio) => {
  const channel = useMemo(() => (typeof BroadcastChannel === "function" ? new BroadcastChannel(TAB_CHANNEL) : null), []);
  const inStudioRef = useRef(inStudio);
  useEffect(() => {
    inStudioRef.current = inStudio;
  }, [inStudio]);
  useEffect(() => {
    if (!channel) return undefined;
    channel.onmessage = (e) => {
      if (e.data === "who-is-in-studio" && inStudioRef.current) channel.postMessage("in-studio");
    };
    return () => channel.close();
  }, [channel]);
  return useCallback(
    () =>
      new Promise((resolve) => {
        if (!channel) return resolve(false);
        const probe = new BroadcastChannel(TAB_CHANNEL);
        const done = (v) => {
          probe.close();
          resolve(v);
        };
        probe.onmessage = (e) => e.data === "in-studio" && done(true);
        probe.postMessage("who-is-in-studio");
        setTimeout(() => done(false), 300);
      }),
    [channel]
  );
};

/**
 * Go Live (station). The server keeps the live state honest (webhooks + checks with 100ms):
 * if the host drops, the broadcast keeps running for the grace period and this page offers
 * "Rejoin" with a countdown; after that the server ends it. "End broadcast" ends it for everyone.
 */
const LivePage = () => {
  const { modal } = AntApp.useApp();
  const run = useAction();
  const upload = useS3Upload();
  const [form] = Form.useForm();
  const [inStudio, setInStudio] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);

  // Ensures the room exists and its 100ms codes are fresh; the status below is the live truth.
  const roomQuery = useGetLiveRoomQuery(undefined, { refetchOnMountOrArgChange: true });
  const statusQuery = useGetStudioStatusQuery(undefined, {
    refetchOnMountOrArgChange: true,
    pollingInterval: inStudio ? 5000 : 10000,
    skipPollingIfUnfocused: !inStudio,
  });
  const { data: profile } = useGetProfileQuery();
  const [createRoom, { isLoading: creating }] = useCreateLiveRoomMutation();
  const [saveDetails] = useUpdateStudioDetailsMutation();
  const [endBroadcast, { isLoading: ending }] = useEndBroadcastMutation();
  const otherTabInStudio = useStudioTabs(inStudio);

  const status = statusQuery.data;
  // The host code comes from get-my-live-room, which reads the room's codes from 100ms each time;
  // the stored copy in the status can be stale (an old code makes 100ms refuse the connection).
  const freshHostCode = roomQuery.data?.roomCodes?.find((c) => c.role === "host" && c.enabled !== false)?.code;
  const room = status?.room ? { ...status.room, hostCode: freshHostCode ?? status.room.hostCode } : status?.room;
  const session = status?.session;
  const isLive = Boolean(session);
  const now = useNow(isLive);

  // Leaving the page while hosting: the broadcast keeps running for the grace period.
  useEffect(() => {
    if (!inStudio) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [inStudio]);

  const refetchAll = () => {
    roomQuery.refetch();
    statusQuery.refetch();
  };

  /** Save title / description / cover (uploads a new cover first). */
  const persistDetails = async () => {
    const values = await form.validateFields();
    setSavingDetails(true);
    try {
      let coverImage = typeof values.cover === "string" ? values.cover : room?.next?.coverImage ?? "";
      if (values.cover instanceof Blob) coverImage = await upload(values.cover, "podcast_cover");
      if (!values.cover) coverImage = "";
      return await run(
        saveDetails({ title: values.title?.trim() ?? "", description: values.description?.trim() ?? "", coverImage }),
        { silent: true, error: "Couldn’t save the broadcast details" }
      );
    } catch (e) {
      if (e?.errorFields) return null; // form validation message is shown inline
      throw e;
    } finally {
      setSavingDetails(false);
    }
  };

  const enterStudio = async ({ saveFirst = false } = {}) => {
    if (saveFirst && !(await persistDetails())) return;
    if (await otherTabInStudio()) {
      modal.warning({
        title: "Already hosting in another tab",
        content: "Close the other studio tab first, so the broadcast has a single host.",
      });
      return;
    }
    setInStudio(true);
  };

  const confirmEnd = () =>
    modal.confirm({
      title: "End the broadcast for everyone?",
      content: "Listeners are disconnected and the recording is finalised. This can’t be undone.",
      okText: "End broadcast",
      okButtonProps: { danger: true },
      onOk: async () => {
        const res = await run(endBroadcast(), { success: "Broadcast ended" });
        if (res) setInStudio(false);
      },
    });

  const header = (
    <PageHeader
      title="Go Live"
      subtitle="Broadcast live to everyone listening on the station."
      actions={isLive ? <StatusBadge tone="danger">Live now</StatusBadge> : room ? <StatusBadge>Offline</StatusBadge> : null}
    />
  );

  const error = statusQuery.error || roomQuery.error;
  if (error && !status) {
    return (
      <>
        {header}
        <Surface>
          <ErrorState error={error} onRetry={refetchAll} />
        </Surface>
      </>
    );
  }

  // ── Live bar (shown above the studio and on the "rejoin" card)
  const liveFor = session ? clock(now - new Date(session.startedAt).getTime()) : "";
  const recordingWarn = session && session.recordingStatus !== "recording" && session.recordingStatus !== "ready" && now - new Date(session.startedAt).getTime() > RECORDING_GRACE_MS;
  const liveBar = session ? (
    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-white px-4 py-3">
      <span className="inline-flex items-center gap-2 font-semibold text-danger">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" /> LIVE · {liveFor}
      </span>
      {typeof session.viewers === "number" ? (
        <span className="inline-flex items-center gap-1.5 text-sm text-muted">
          <Eye size={15} /> {session.viewers} {session.viewers === 1 ? "viewer" : "viewers"}
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1.5 text-sm">
        {session.recordingStatus === "recording" ? (
          <>
            <CircleDot size={15} className="text-danger" /> Recording
          </>
        ) : session.recordingStatus === "failed" ? (
          <span className="inline-flex items-center gap-1.5 text-danger">
            <TriangleAlert size={15} /> Recording failed
          </span>
        ) : recordingWarn ? (
          <Tooltip title="Turn on auto-recording in the 100ms template, or start recording from the studio controls.">
            <span className="inline-flex items-center gap-1.5 text-amber-600">
              <TriangleAlert size={15} /> Not recording
            </span>
          </Tooltip>
        ) : (
          <span className="text-muted">Recording starting…</span>
        )}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-muted">{session.title}</span>
      <Button danger icon={<Square size={14} />} loading={ending} onClick={confirmEnd}>
        End broadcast
      </Button>
    </div>
  ) : null;

  if (inStudio && room?.hostCode) {
    return (
      <>
        {header}
        {liveBar}
        <div className="h-[calc(100vh-280px)] min-h-[520px] overflow-hidden rounded-2xl border border-line bg-black shadow-card">
          <Suspense fallback={<PageLoader />}>
            <HMSPrebuilt
              roomCode={room.hostCode}
              options={{ userName: profile?.name || "Preach Radio" }}
              onLeave={() => {
                setInStudio(false);
                statusQuery.refetch();
              }}
            />
          </Suspense>
        </div>
        <p className="mt-2 text-xs text-muted">
          Leaving the studio doesn’t end the broadcast: listeners stay connected for {Math.round((status?.graceSeconds ?? 300) / 60)} minutes so you can rejoin. Use
          “End broadcast” to finish.
        </p>
      </>
    );
  }

  const graceLeft = session?.graceEndsAt ? new Date(session.graceEndsAt).getTime() - now : null;
  const loading = statusQuery.isLoading || roomQuery.isLoading;

  return (
    <>
      {header}
      {liveBar}
      <Surface>
        {loading ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : !room ? (
          <div className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
            <div className="mb-6 grid h-20 w-20 place-items-center rounded-full bg-canvas text-muted">
              <RadioTower size={34} strokeWidth={1.6} />
            </div>
            <h2 className="text-xl font-semibold text-ink">Set up your studio</h2>
            <p className="mt-2 text-sm text-muted">Create the station&apos;s live room once. You can broadcast from it any time after that.</p>
            <Button type="primary" size="large" className="mt-6" loading={creating} onClick={() => run(createRoom(), { success: "Studio is ready" }).then(refetchAll)}>
              Create live room
            </Button>
          </div>
        ) : !room.hostCode ? (
          <div className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
            <h2 className="text-xl font-semibold text-ink">Studio unavailable</h2>
            <p className="mt-2 text-sm text-muted">The live room has no host access code yet. Try again in a moment.</p>
            <Button className="mt-6" onClick={refetchAll}>
              Retry
            </Button>
          </div>
        ) : isLive ? (
          <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
            <div className="mb-6 grid h-20 w-20 place-items-center rounded-full bg-red-50 text-danger">
              <Radio size={34} strokeWidth={1.6} />
            </div>
            {session.hostConnected ? (
              <>
                <h2 className="text-xl font-semibold text-ink">You’re on air from another tab or device</h2>
                <p className="mt-2 text-sm text-muted">Joining here too adds a second host connection.</p>
                <Button type="primary" size="large" className="mt-6" onClick={() => enterStudio()}>
                  Join here
                </Button>
              </>
            ) : (
              <>
                <h2 className="text-xl font-semibold text-ink">Your broadcast is still live</h2>
                <p className="mt-2 text-sm text-muted">
                  {graceLeft !== null && graceLeft > 0 ? (
                    <>
                      Rejoin within <span className="font-semibold text-danger">{clock(graceLeft)}</span>, or it ends automatically.
                    </>
                  ) : (
                    "Ending the broadcast…"
                  )}
                </p>
                <Button type="primary" size="large" className="mt-6" disabled={graceLeft !== null && graceLeft <= 0} onClick={() => enterStudio()}>
                  Rejoin broadcast
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-xl py-6">
            <h2 className="text-xl font-semibold text-ink">Your studio is ready</h2>
            <p className="mt-1 text-sm text-muted">Add what this broadcast is about, then check your microphone and camera in the studio before going live.</p>
            <Form
              form={form}
              layout="vertical"
              requiredMark="optional"
              className="mt-6"
              disabled={savingDetails}
              key={room.id}
              initialValues={{ title: room.next?.title, description: room.next?.description, cover: room.next?.coverImage || null }}
            >
              <Form.Item name="title" label="Title" rules={[{ required: true, whitespace: true, message: "Give the broadcast a title" }]}>
                <Input maxLength={120} showCount placeholder="e.g. Sunday Worship Service" />
              </Form.Item>
              <Form.Item name="description" label="Description">
                <Input.TextArea maxLength={500} showCount autoSize={{ minRows: 2, maxRows: 5 }} placeholder="What will you share today? (optional)" />
              </Form.Item>
              <Form.Item name="cover" label="Cover image" valuePropName="value">
                <ImageUpload aspect="aspect-video" />
              </Form.Item>
              <Alert
                type="info"
                showIcon
                className="mb-5"
                message={`If your connection drops, the broadcast stays live for ${Math.round((status?.graceSeconds ?? 300) / 60)} minutes so you can rejoin.`}
              />
              <Button type="primary" size="large" loading={savingDetails} onClick={() => enterStudio({ saveFirst: true })}>
                Enter studio
              </Button>
            </Form>
          </div>
        )}
      </Surface>
    </>
  );
};

export default LivePage;
