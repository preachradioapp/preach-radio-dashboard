import { useMemo } from "react";
import { App as AntApp, Button, Form, Input, Progress, Segmented, Tooltip } from "antd";
import { Megaphone, Send } from "lucide-react";
import { useCreateBroadcastMutation, useGetBroadcastsQuery } from "../../api/adminApi";
import PodcastPicker from "../../components/PodcastPicker";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import Surface from "../../components/ui/Surface";
import { useAction } from "../../hooks/useAction";
import { useListParams } from "../../hooks/useListParams";
import { formatDateTime, formatNumber, fromNow } from "../../lib/format";

const TITLE_MAX = 200;
const MESSAGE_MAX = 1000;

const AUDIENCES = [
  { label: "Everyone", value: "all" },
  { label: "Listeners", value: "listeners" },
  { label: "Creators", value: "creators" },
];
const AUDIENCE_LABEL = Object.fromEntries(AUDIENCES.map((a) => [a.value, a.label]));

const STATUS = {
  pending: { tone: "neutral", label: "Queued" },
  running: { tone: "brand", label: "Sending" },
  done: { tone: "success", label: "Delivered" },
  failed: { tone: "danger", label: "Failed" },
};
const isActive = (b) => b.status === "pending" || b.status === "running";

/**
 * Announcements: one message to everyone / listeners / creators. The server writes it to each
 * user's in-app notifications and sends a push to their devices, in the background; this page
 * shows the progress (polls while a send is running).
 */
const AnnouncementsPage = () => {
  const [form] = Form.useForm();
  const { modal } = AntApp.useApp();
  const run = useAction();
  const list = useListParams({ limit: 10 });
  const [createBroadcast, { isLoading: sending }] = useCreateBroadcastMutation();

  // First fetch tells us whether a send is running; poll only then.
  const first = useGetBroadcastsQuery(list.queryArgs);
  const running = useMemo(() => (first.data?.result ?? []).some(isActive), [first.data]);
  const { data, isLoading, isFetching, error, refetch } = useGetBroadcastsQuery(list.queryArgs, {
    pollingInterval: running ? 4000 : 0,
    skipPollingIfUnfocused: true,
  });

  const send = (values) => {
    const audience = values.audience ?? "all";
    const body = {
      title: values.title.trim(),
      message: values.message.trim(),
      audience,
      ...(values.podcastId ? { data: { entity: "PODCAST", entityId: values.podcastId } } : {}),
    };
    modal.confirm({
      title: `Send to ${AUDIENCE_LABEL[audience].toLowerCase()}?`,
      content: "Everyone in this audience gets it in their notifications, and as a push on their phones. This can’t be undone.",
      okText: "Send announcement",
      onOk: async () => {
        const res = await run(createBroadcast(body), { success: "Announcement queued — delivery has started" });
        if (res) form.resetFields();
      },
    });
  };

  const columns = [
    {
      title: "Announcement",
      dataIndex: "title",
      render: (title, b) => (
        <div className="max-w-md">
          <div className="font-medium text-ink">{title}</div>
          <div className="line-clamp-2 text-xs text-muted">{b.message}</div>
        </div>
      ),
    },
    { title: "Audience", dataIndex: "audience", render: (a) => AUDIENCE_LABEL[a] ?? a },
    {
      title: "Status",
      dataIndex: "status",
      render: (s, b) => {
        const st = STATUS[s] ?? STATUS.pending;
        const badge = <StatusBadge tone={st.tone}>{st.label}</StatusBadge>;
        return b.lastError && s !== "done" ? <Tooltip title={b.lastError}>{badge}</Tooltip> : badge;
      },
    },
    {
      title: "Reached",
      key: "reach",
      render: (_, b) =>
        isActive(b) ? (
          <div className="w-36">
            <Progress percent={100} status="active" showInfo={false} size="small" />
            <span className="text-xs text-muted">{formatNumber(b.recipients)} so far</span>
          </div>
        ) : (
          <span>
            {formatNumber(b.recipients)} <span className="text-xs text-muted">· {formatNumber(b.pushed)} push</span>
          </span>
        ),
    },
    {
      title: "Sent",
      dataIndex: "createdAt",
      render: (d) => (
        <Tooltip title={formatDateTime(d)}>
          <span className="text-muted">{fromNow(d)}</span>
        </Tooltip>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Announcements" subtitle="Send a message to the app’s users — in their notifications and as a push." />

      <Surface className="mb-6 max-w-2xl">
        <Form form={form} layout="vertical" requiredMark="optional" onFinish={send} disabled={sending} initialValues={{ audience: "all" }}>
          <Form.Item name="audience" label="Send to">
            <Segmented options={AUDIENCES} />
          </Form.Item>
          <Form.Item name="title" label="Title" rules={[{ required: true, whitespace: true, message: "Enter a title" }]}>
            <Input maxLength={TITLE_MAX} showCount placeholder="e.g. Easter service is live tonight" />
          </Form.Item>
          <Form.Item name="message" label="Message" rules={[{ required: true, whitespace: true, message: "Enter a message" }]}>
            <Input.TextArea maxLength={MESSAGE_MAX} showCount autoSize={{ minRows: 3, maxRows: 6 }} placeholder="What should people know?" />
          </Form.Item>
          <Form.Item
            name="podcastId"
            label="Open a message when tapped"
            extra="Optional. Tapping the notification plays this podcast or clip."
          >
            <PodcastPicker multiple={false} />
          </Form.Item>
          <Button type="primary" htmlType="submit" icon={<Send size={15} />} loading={sending}>
            Send announcement
          </Button>
        </Form>
      </Surface>

      <Surface padded={false}>
        <DataTable
          columns={columns}
          data={data?.result}
          meta={data?.meta}
          loading={isLoading}
          fetching={isFetching && !isLoading && !running}
          error={error}
          onRetry={refetch}
          page={list.page}
          limit={list.limit}
          onPageChange={list.onPageChange}
          empty={{ icon: Megaphone, title: "No announcements yet", description: "Announcements you send show up here with their delivery status." }}
        />
      </Surface>
    </>
  );
};

export default AnnouncementsPage;
