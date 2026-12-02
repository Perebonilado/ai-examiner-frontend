import { AuthService } from "@/api-services/auth.service";
import { CourseService } from "@/api-services/course.service";
import { DocumentTopicService } from "@/api-services/document-topic.service";
import { DocumentService } from "@/api-services/document.service";
import { FileUploadService } from "@/api-services/file-upload.service";
import { LookUpService } from "@/api-services/look-up.service";
import { PermissionService } from "@/api-services/permission.service";
import { PlanService } from "@/api-services/plans.service";
import { QuestionsService } from "@/api-services/questions.service";
import { SubscriptionService } from "@/api-services/subscription.service";
import { UserService } from "@/api-services/user.service";
import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import PermissionsReducer from "../features/permissionSlice";
import LoadingAndErrorReducer from "../features/loaderSlice";
import { DocumentMessageService } from "@/api-services/document-message.service";
import { QuestionProgressService } from "@/api-services/question-progress.service";
import { SpeechService } from "@/api-services/speech.service";
import { SharedQuestionsService } from "@/api-services/shared-questions.service";
import { IpService } from "@/api-services/ip.service";
import { PerformanceTrackingService } from "@/api-services/performance-tracking.service";
import { CallCreditsService } from "@/api-services/call-credits.service";
import { PreferredLanguageService } from "@/api-services/preferred-language.service";
import { documentChatReducer } from "@/features/documentChatSlice";
import { imageSearchReducer } from "@/features/imageSearchSlice";
import { navigationSliceReducer } from "@/features/navigationSlice";
import { newTestSliceReducer } from "@/features/newTestSlice";
import { ReadingProgressService } from "@/api-services/reading-progress.service";
import { EasyReadService } from "@/api-services/easy-read.service";
import { VisualizeService } from "@/api-services/visualize.service";
import { DeepDiveService } from "@/api-services/deepDive.service";
import { AdminService, EmailPreferencesService } from "@/api-services/admin.service";
import { FeedbackService } from "@/api-services/feedback.service";

export const reduxStore = configureStore({
  reducer: {
    [QuestionsService.reducerPath]: QuestionsService.reducer,
    [AuthService.reducerPath]: AuthService.reducer,
    [CourseService.reducerPath]: CourseService.reducer,
    [DocumentService.reducerPath]: DocumentService.reducer,
    [FileUploadService.reducerPath]: FileUploadService.reducer,
    [DocumentTopicService.reducerPath]: DocumentTopicService.reducer,
    [LookUpService.reducerPath]: LookUpService.reducer,
    [PlanService.reducerPath]: PlanService.reducer,
    [SubscriptionService.reducerPath]: SubscriptionService.reducer,
    [UserService.reducerPath]: UserService.reducer,
    [PermissionService.reducerPath]: PermissionService.reducer,
    [DocumentMessageService.reducerPath]: DocumentMessageService.reducer,
    [QuestionProgressService.reducerPath]: QuestionProgressService.reducer,
    [SpeechService.reducerPath]: SpeechService.reducer,
    [SharedQuestionsService.reducerPath]: SharedQuestionsService.reducer,
    [IpService.reducerPath]: IpService.reducer,
    [CallCreditsService.reducerPath]: CallCreditsService.reducer,
    [PerformanceTrackingService.reducerPath]:
      PerformanceTrackingService.reducer,
    [PreferredLanguageService.reducerPath]: PreferredLanguageService.reducer,
    [EasyReadService.reducerPath]: EasyReadService.reducer,
    [VisualizeService.reducerPath]: VisualizeService.reducer,
    [DeepDiveService.reducerPath]: DeepDiveService.reducer,
    [ReadingProgressService.reducerPath]: ReadingProgressService.reducer,
    [AdminService.reducerPath]: AdminService.reducer,
    [EmailPreferencesService.reducerPath]: EmailPreferencesService.reducer,
    [FeedbackService.reducerPath]: FeedbackService.reducer,
    permissionsState: PermissionsReducer,
    loadingAndErrorState: LoadingAndErrorReducer,
    documentChatReducer: documentChatReducer,
    imageSearchReducer: imageSearchReducer,
    navigationSliceReducer: navigationSliceReducer,
    newTestSliceReducer: newTestSliceReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat([
      QuestionsService.middleware,
      AuthService.middleware,
      CourseService.middleware,
      DocumentService.middleware,
      FileUploadService.middleware,
      DocumentTopicService.middleware,
      LookUpService.middleware,
      PlanService.middleware,
      SubscriptionService.middleware,
      CallCreditsService.middleware,
      UserService.middleware,
      PermissionService.middleware,
      DocumentMessageService.middleware,
      QuestionProgressService.middleware,
      SpeechService.middleware,
      SharedQuestionsService.middleware,
      IpService.middleware,
      PerformanceTrackingService.middleware,
      PreferredLanguageService.middleware,
      ReadingProgressService.middleware,
      EasyReadService.middleware,
      VisualizeService.middleware,
      DeepDiveService.middleware,
      AdminService.middleware,
      EmailPreferencesService.middleware,
      FeedbackService.middleware,
    ]),
});

export type RootState = ReturnType<typeof reduxStore.getState>;

export type AppDispatch = typeof reduxStore.dispatch;

setupListeners(reduxStore.dispatch);
