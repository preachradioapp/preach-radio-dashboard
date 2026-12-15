import { useState } from "react";
import PropTypes from "prop-types";
import { Collapse, Drawer, Pagination, Skeleton } from "antd";
import { Play } from "lucide-react";
import { useGetSeriesDetailQuery, useGetSeriesSessionEpisodesQuery } from "../../api/seriesApi";
import CoverImage from "../../components/ui/CoverImage";
import { EmptyState, ErrorState } from "../../components/ui/States";
import StatusBadge from "../../components/ui/StatusBadge";
import UserCell from "../../components/ui/UserCell";
import { formatDateTime, pluralize, podcastDurationLabel } from "../../lib/format";
import PodcastPreview from "../media/PodcastPreview";
import SeriesReviewActions from "./SeriesReviewActions";
import { SERIES_STATUS } from "./seriesStatus";

const EPISODES_PER_PAGE = 20;

const sessionName = (s) => (s.title ? `Session ${s.number} · ${s.title}` : `Session ${s.number}`);

const SessionEpisodes = ({ seriesId, sessionId, onPlay }) => {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useGetSeriesSessionEpisodesQuery({ id: seriesId, sessionId, page, limit: EPISODES_PER_PAGE });
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading) return <Skeleton active paragraph={{ rows: 3 }} title={false} />;
  const episodes = data?.result ?? [];
  if (episodes.length === 0) return <div className="py-2 text-sm text-muted">No episodes in this session.</div>;
  return (
    <div>
      <ul className="m-0 list-none divide-y divide-line p-0">
        {episodes.map((e, i) => (
          <li key={e._id}>
            <button
              type="button"
              onClick={() => onPlay(e._id)}
              className="flex w-full items-center gap-3 border-0 bg-transparent px-1 py-2.5 text-left hover:bg-canvas"
            >
              <span className="w-8 shrink-0 text-xs font-semibold tabular-nums text-muted">E{e.episodeNumber ?? (page - 1) * EPISODES_PER_PAGE + i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{e.title}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted">{podcastDurationLabel(e)}</span>
              <Play size={14} className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {data?.meta?.total > EPISODES_PER_PAGE && (
        <div className="mt-3 flex justify-center">
          <Pagination size="small" current={page} pageSize={EPISODES_PER_PAGE} total={data.meta.total} onChange={setPage} showSizeChanger={false} />
        </div>
      )}
    </div>
  );
};

SessionEpisodes.propTypes = { seriesId: PropTypes.string.isRequired, sessionId: PropTypes.string.isRequired, onPlay: PropTypes.func.isRequired };

/** Drawer with the full series: details, review state, sessions and their episodes. */
const SeriesView = ({ seriesId, onClose }) => {
  const { data: s, isFetching, error, refetch } = useGetSeriesDetailQuery(seriesId, { skip: !seriesId });
  const [previewId, setPreviewId] = useState(null);
  const status = SERIES_STATUS[s?.status];

  return (
    <Drawer open={Boolean(seriesId)} onClose={onClose} width={640} destroyOnClose title={s?.title || "Series"}>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !s ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <div className={`space-y-5 ${isFetching ? "opacity-70" : ""}`}>
          <CoverImage src={s.coverImage} iconSize={36} className="aspect-video w-full rounded-xl object-cover" />
          <div className="flex flex-wrap items-center gap-2">
            {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
            <span className="text-xs text-muted">
              {pluralize(s.totalSessions ?? 0, "session")} · {pluralize(s.totalEpisodes ?? 0, "episode")}
            </span>
          </div>
          {s.status === "rejected" && (
            <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <div className="font-medium">Rejected{s.reviewedAt ? ` on ${formatDateTime(s.reviewedAt)}` : ""}</div>
              {s.rejectReason && <p className="mt-1 whitespace-pre-line">{s.rejectReason}</p>}
            </div>
          )}
          {s.status === "approved" && s.reviewedAt && <div className="text-xs text-muted">Approved on {formatDateTime(s.reviewedAt)}</div>}
          {s.creator && <UserCell name={s.creator.name} image={s.creator.profile_image} subtitle="Creator" />}
          {s.categories?.length > 0 && <div className="text-xs font-medium text-brand">{s.categories.map((c) => c.name).join(" · ")}</div>}
          {s.description && <p className="whitespace-pre-line text-sm leading-relaxed text-ink-soft">{s.description}</p>}
          <SeriesReviewActions series={s} onDeleted={onClose} />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-ink">Sessions</h4>
            {(s.sessions ?? []).length === 0 ? (
              <EmptyState title="No sessions" />
            ) : (
              <Collapse
                accordion
                items={s.sessions.map((sess) => ({
                  key: sess._id,
                  label: (
                    <span className="flex items-center justify-between gap-3">
                      <span className="truncate font-medium">{sessionName(sess)}</span>
                      <span className="shrink-0 text-xs text-muted">{pluralize(sess.totalEpisodes ?? 0, "episode")}</span>
                    </span>
                  ),
                  children: <SessionEpisodes seriesId={s._id} sessionId={sess._id} onPlay={setPreviewId} />,
                }))}
              />
            )}
          </div>
        </div>
      )}
      <PodcastPreview podcastId={previewId} onClose={() => setPreviewId(null)} />
    </Drawer>
  );
};

SeriesView.propTypes = { seriesId: PropTypes.string, onClose: PropTypes.func.isRequired };

export default SeriesView;
