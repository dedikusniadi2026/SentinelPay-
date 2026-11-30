import { datadogRum } from '@datadog/browser-rum';
import { reactPlugin } from '@datadog/browser-rum-react';

datadogRum.init({
    applicationId: '567beb5f-6d61-4f72-b3ac-54cff0f651cb',
    clientToken: 'pub6b86cd710fe886079276c366f2aafef5',
    remoteConfiguration: {
        id: 'cd757668-e5d6-4e7d-8a5b-0a0112034692',
    },
    site: 'datadoghq.com',
    service: '<SERVICE_NAME>',
    env: '<ENV_NAME>',				// e.g. 'prod', 'staging-1', 'dev'
    version: '<VERSION_NUMBER>',	// e.g. '1.0.0'
    sessionSampleRate: 100,			// capture 100% of sessions
    sessionReplaySampleRate: 20,	// capture 20% of sessions with replay
    trackResources: true,			// Enable Resource tracking
    trackUserInteractions: true,	// Enable Action tracking
    trackLongTasks: true,			// Enable Long Tasks tracking

    // ----- Recommended Options -----
    // allowedTracingUrls: '<BACKEND_URL>',		// Enable distributed tracing
    // defaultPrivacyLevel: 'mask-user-input',	// 'mask-user-input' | 'allow' | 'mask'
    plugins: [reactPlugin({ router: false })],
});