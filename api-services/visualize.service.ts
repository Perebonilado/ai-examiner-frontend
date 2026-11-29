import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import Cookies from "js-cookie";
import { API_BASE_URL, accessToken } from "../constants";
import {
  baseQueryWithLogoutOnTokenExpiration,
  secondsToMilliSeconds,
} from "@/utils";
import {
  ChapterListModel,
  ChapterManifestModel,
  ChapterSummaryModel,
  VisualListModel,
  VisualSceneModel,
  VisualSummaryModel,
} from "@/models/visualize.model";

const baseQuery = fetchBaseQuery({
  baseUrl: `${API_BASE_URL}/visualize`,
  timeout: secondsToMilliSeconds(30),
  prepareHeaders(headers) {
    const token = Cookies.get(accessToken);
    if (token) headers.set("authorization", `Bearer ${token}`);
    return headers;
  },
});

// Background work: never the full-screen loader, never an error toast (the panel shows its own states).
const quiet = { triggerLoading: false, silentErrors: true };

/** Visualize (Easy Read): a page of the document as a narrated, animated illustration. */
export const VisualizeService = createApi({
  reducerPath: "visualize",
  baseQuery: baseQueryWithLogoutOnTokenExpiration(baseQuery),
  tagTypes: ["visuals", "chapters"],
  endpoints: (build) => ({
    /** Every page that has a visual or is being made, and this month's allowance. Polled while one is being made. */
    getVisuals: build.query<VisualListModel, { documentId: string }>({
      query: ({ documentId }) => ({ url: `/${documentId}` }),
      providesTags: ["visuals"],
      extraOptions: quiet,
    }),
    /** Starts making a page's visual (or says where it stands). */
    startVisual: build.mutation<
      VisualSummaryModel,
      { documentId: string; page: number; retry?: boolean }
    >({
      query: ({ documentId, page, retry }) => ({
        url: `/${documentId}/pages/${page}`,
        method: "POST",
        body: { retry: !!retry },
      }),
      invalidatesTags: ["visuals"],
      extraOptions: quiet,
    }),
    getVisualScene: build.query<VisualSceneModel, { documentId: string; page: number }>({
      query: ({ documentId, page }) => ({ url: `/${documentId}/pages/${page}` }),
      extraOptions: quiet,
    }),

    /** Every chapter of the document and where its video stands. Polled while one is being made. */
    getChapters: build.query<ChapterListModel, { documentId: string }>({
      query: ({ documentId }) => ({ url: `/${documentId}/chapters` }),
      providesTags: ["chapters"],
      extraOptions: quiet,
    }),
    /** Starts making a chapter's video (or says where it stands). */
    startChapter: build.mutation<ChapterSummaryModel, { documentId: string; topicId: string; retry?: boolean }>({
      query: ({ documentId, topicId, retry }) => ({
        url: `/${documentId}/chapters/${topicId}`,
        method: "POST",
        body: { retry: !!retry },
      }),
      invalidatesTags: ["chapters", "visuals"],
      extraOptions: quiet,
    }),
    /** The whole document: makes every chapter that has no video yet, one after another. */
    startDocumentVideo: build.mutation<ChapterListModel, { documentId: string }>({
      query: ({ documentId }) => ({ url: `/${documentId}/document`, method: "POST" }),
      invalidatesTags: ["chapters", "visuals"],
      extraOptions: quiet,
    }),
    /** The chapter as one video: its parts in order, and the checklist of what it explains. */
    getChapter: build.query<ChapterManifestModel, { documentId: string; topicId: string }>({
      query: ({ documentId, topicId }) => ({ url: `/${documentId}/chapters/${topicId}` }),
      providesTags: ["chapters"],
      extraOptions: quiet,
    }),
    getChapterScene: build.query<VisualSceneModel, { documentId: string; topicId: string; seq: number }>({
      query: ({ documentId, topicId, seq }) => ({ url: `/${documentId}/chapters/${topicId}/scenes/${seq}` }),
      extraOptions: quiet,
    }),
  }),
});

/** The narration, held in memory so the timeline can always be dragged. Returns an object URL. */
export const fetchVisualAudio = async (documentId: string, page: number) => {
  const token = Cookies.get(accessToken);
  const response = await fetch(
    `${API_BASE_URL}/visualize/${documentId}/pages/${page}/audio`,
    { headers: token ? { authorization: `Bearer ${token}` } : {} }
  );
  if (!response.ok) throw new Error("The narration could not be loaded");
  return URL.createObjectURL(await response.blob());
};

/** One part of a chapter's narration, held in memory. Returns an object URL. */
export const fetchChapterAudio = async (documentId: string, topicId: string, seq: number) => {
  const token = Cookies.get(accessToken);
  const response = await fetch(
    `${API_BASE_URL}/visualize/${documentId}/chapters/${topicId}/scenes/${seq}/audio`,
    { headers: token ? { authorization: `Bearer ${token}` } : {} }
  );
  if (!response.ok) throw new Error("The narration could not be loaded");
  return URL.createObjectURL(await response.blob());
};

export const {
  useGetVisualsQuery,
  useStartVisualMutation,
  useGetVisualSceneQuery,
  useGetChaptersQuery,
  useStartChapterMutation,
  useStartDocumentVideoMutation,
  useGetChapterQuery,
  useGetChapterSceneQuery,
} = VisualizeService;
