import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import Cookies from "js-cookie";
import { API_BASE_URL, accessToken } from "../constants";
import { baseQueryWithLogoutOnTokenExpiration, secondsToMilliSeconds } from "@/utils";
import { DiveConceptArgs, DiveConceptModel, DiveTermsModel } from "@/models/deepDive.model";

const baseQuery = fetchBaseQuery({
  baseUrl: `${API_BASE_URL}/deep-dive`,
  timeout: secondsToMilliSeconds(40),
  prepareHeaders(headers) {
    const token = Cookies.get(accessToken);
    if (token) headers.set("authorization", `Bearer ${token}`);
    return headers;
  },
});

// Never the full-screen loader or an error toast: the reader shows its own states.
const quiet = { triggerLoading: false, silentErrors: true };

/** Deep Dive (Easy Read): the ideas on a page, and the page for one idea. */
export const DeepDiveService = createApi({
  reducerPath: "deepDive",
  baseQuery: baseQueryWithLogoutOnTokenExpiration(baseQuery),
  keepUnusedDataFor: 60 * 30,
  endpoints: (build) => ({
    getDeepDiveTerms: build.query<DiveTermsModel, { documentId: string; page: number }>({
      query: ({ documentId, page }) => ({ url: `/${documentId}/pages/${page}` }),
      extraOptions: quiet,
    }),
    /** One page per idea per document, however the reader got to it. */
    getDeepDiveIdea: build.query<DiveConceptModel, DiveConceptArgs>({
      query: ({ documentId, ...body }) => ({ url: `/${documentId}/ideas`, method: "POST", body }),
      serializeQueryArgs: ({ queryArgs }) => `${queryArgs.documentId}#${queryArgs.key}`,
      extraOptions: quiet,
    }),
  }),
});

export const { useGetDeepDiveTermsQuery, useLazyGetDeepDiveIdeaQuery, usePrefetch: useDeepDivePrefetch } = DeepDiveService;
