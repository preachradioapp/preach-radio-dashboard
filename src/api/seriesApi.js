import { toQueryString } from "../lib/formData";
import { baseApi, listTags, TAGS, unwrapData } from "./baseApi";

/** Series → Sessions → Episodes. Creators build them; admins review, approve/reject and delete. */
export const seriesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAdminSeries: build.query({
      query: (params) => `/series/admin/all${toQueryString(params)}`,
      transformResponse: unwrapData,
      providesTags: listTags(TAGS.Series),
    }),
    getSeriesDetail: build.query({
      query: (id) => `/series/get-single/${id}`,
      transformResponse: unwrapData,
      providesTags: (r, e, id) => [{ type: TAGS.Series, id }],
    }),
    getSeriesSessionEpisodes: build.query({
      query: ({ id, sessionId, ...params }) => `/series/${id}/sessions/${sessionId}/episodes${toQueryString(params)}`,
      transformResponse: unwrapData,
      providesTags: (r, e, { id }) => [{ type: TAGS.Series, id }],
    }),
    reviewSeries: build.mutation({
      query: ({ id, status, reason }) => ({
        url: `/series/review/${id}`,
        method: "PATCH",
        body: reason ? { status, reason } : { status },
      }),
      invalidatesTags: (r, e, { id }) => [{ type: TAGS.Series, id }, { type: TAGS.Series, id: "LIST" }],
    }),
    deleteSeries: build.mutation({
      query: (id) => ({ url: `/series/delete/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: TAGS.Series, id: "LIST" }, TAGS.Podcast],
    }),
  }),
});

export const {
  useGetAdminSeriesQuery,
  useGetSeriesDetailQuery,
  useGetSeriesSessionEpisodesQuery,
  useReviewSeriesMutation,
  useDeleteSeriesMutation,
} = seriesApi;
