import { useCallback } from "react";
import { Button, Pagination, Segmented } from "antd";
import { Eye, Library } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useGetAdminSeriesQuery } from "../../api/seriesApi";
import CoverImage from "../../components/ui/CoverImage";
import PageHeader from "../../components/ui/PageHeader";
import SearchInput from "../../components/ui/SearchInput";
import { CardGridSkeleton, EmptyState, ErrorState } from "../../components/ui/States";
import StatusBadge from "../../components/ui/StatusBadge";
import Surface from "../../components/ui/Surface";
import UserCell from "../../components/ui/UserCell";
import { useListParams } from "../../hooks/useListParams";
import { fromNow, pluralize } from "../../lib/format";
import SeriesReviewActions from "./SeriesReviewActions";
import { SERIES_STATUS } from "./seriesStatus";
import SeriesView from "./SeriesView";

const TABS = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

const SeriesPage = () => {
  const list = useListParams({ limit: 12, filters: { status: "pending" } });
  const [params, setParams] = useSearchParams();
  const viewId = params.get("view");
  const status = list.filters.status;
  const { data, isLoading, isFetching, error, refetch } = useGetAdminSeriesQuery({ ...list.queryArgs, status: status === "all" ? undefined : status });
  const rows = data?.result ?? [];

  const openView = (id) => setParams({ view: id }, { replace: true });
  const closeView = useCallback(() => setParams({}, { replace: true }), [setParams]);

  return (
    <>
      <PageHeader
        title="Series"
        subtitle="Series built by creators from their episodes. Review them before listeners see them."
        actions={
          <>
            <Segmented value={status} onChange={(v) => list.setFilter("status", v)} options={TABS} />
            <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search title…" />
          </>
        }
      />

      {error ? (
        <Surface>
          <ErrorState error={error} onRetry={refetch} />
        </Surface>
      ) : isLoading ? (
        <CardGridSkeleton />
      ) : rows.length === 0 ? (
        <Surface>
          <EmptyState
            icon={Library}
            title={list.search ? "No series match your search" : status === "pending" ? "Nothing waiting for review" : "No series here yet"}
          />
        </Surface>
      ) : (
        <div className={`grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 ${isFetching ? "opacity-70" : ""}`}>
          {rows.map((s) => {
            const st = SERIES_STATUS[s.status];
            return (
              <article key={s._id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card transition hover:shadow-lift">
                <button type="button" onClick={() => openView(s._id)} className="relative block aspect-video w-full overflow-hidden border-0 bg-canvas p-0" aria-label={`View ${s.title}`}>
                  <CoverImage src={s.coverImage} iconSize={32} className="h-full w-full object-cover" />
                  {st && (
                    <span className="absolute left-2.5 top-2.5">
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                    </span>
                  )}
                </button>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  {s.categories?.length > 0 && <div className="truncate text-xs font-medium text-brand">{s.categories.map((c) => c.name).join(" · ")}</div>}
                  <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{s.title}</h3>
                  {s.creator && <UserCell size={28} name={s.creator.name} image={s.creator.profile_image} />}
                  <div className="text-xs text-muted">
                    {pluralize(s.totalSessions ?? 0, "session")} · {pluralize(s.totalEpisodes ?? 0, "episode")} · Updated {fromNow(s.updatedAt)}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <Button size="small" icon={<Eye size={14} />} onClick={() => openView(s._id)}>
                      View
                    </Button>
                    <SeriesReviewActions series={s} size="small" />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {data?.meta?.total > list.limit && (
        <div className="mt-8 flex justify-center">
          <Pagination current={list.page} pageSize={list.limit} total={data.meta.total} onChange={list.onPageChange} showSizeChanger={false} />
        </div>
      )}

      <SeriesView seriesId={viewId || undefined} onClose={closeView} />
    </>
  );
};

export default SeriesPage;
