import React from 'react';
import ComponentCreator from '@docusaurus/ComponentCreator';

export default [
  {
    path: '/mas-basic/en/markdown-page',
    component: ComponentCreator('/mas-basic/en/markdown-page', '638'),
    exact: true
  },
  {
    path: '/mas-basic/en/docs',
    component: ComponentCreator('/mas-basic/en/docs', '395'),
    routes: [
      {
        path: '/mas-basic/en/docs',
        component: ComponentCreator('/mas-basic/en/docs', '5aa'),
        routes: [
          {
            path: '/mas-basic/en/docs',
            component: ComponentCreator('/mas-basic/en/docs', '8cf'),
            routes: [
              {
                path: '/mas-basic/en/docs/architecture/design-principles',
                component: ComponentCreator('/mas-basic/en/docs/architecture/design-principles', '417'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/architecture/overview',
                component: ComponentCreator('/mas-basic/en/docs/architecture/overview', '9a6'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/category/fastapi-agent',
                component: ComponentCreator('/mas-basic/en/docs/category/fastapi-agent', 'c17'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/category/opentelemetry',
                component: ComponentCreator('/mas-basic/en/docs/category/opentelemetry', 'e16'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/category/temporal',
                component: ComponentCreator('/mas-basic/en/docs/category/temporal', 'c52'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/category/시스템-통합',
                component: ComponentCreator('/mas-basic/en/docs/category/시스템-통합', '701'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/category/아키텍처',
                component: ComponentCreator('/mas-basic/en/docs/category/아키텍처', '9da'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/fastapi-agent/error-handling',
                component: ComponentCreator('/mas-basic/en/docs/fastapi-agent/error-handling', 'c96'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/fastapi-agent/implementation',
                component: ComponentCreator('/mas-basic/en/docs/fastapi-agent/implementation', 'd45'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/fastapi-agent/overview',
                component: ComponentCreator('/mas-basic/en/docs/fastapi-agent/overview', 'dc1'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/integration/e2e-tracing',
                component: ComponentCreator('/mas-basic/en/docs/integration/e2e-tracing', '6d1'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/integration/monitoring',
                component: ComponentCreator('/mas-basic/en/docs/integration/monitoring', '2e5'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/integration/overview',
                component: ComponentCreator('/mas-basic/en/docs/integration/overview', 'd1c'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/intro',
                component: ComponentCreator('/mas-basic/en/docs/intro', '056'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/opentelemetry/backends',
                component: ComponentCreator('/mas-basic/en/docs/opentelemetry/backends', 'b72'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/opentelemetry/logging',
                component: ComponentCreator('/mas-basic/en/docs/opentelemetry/logging', 'e2e'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/opentelemetry/metrics',
                component: ComponentCreator('/mas-basic/en/docs/opentelemetry/metrics', '5d2'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/opentelemetry/overview',
                component: ComponentCreator('/mas-basic/en/docs/opentelemetry/overview', '42e'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/temporal/advanced-patterns',
                component: ComponentCreator('/mas-basic/en/docs/temporal/advanced-patterns', 'b83'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/temporal/error-handling',
                component: ComponentCreator('/mas-basic/en/docs/temporal/error-handling', '21c'),
                exact: true,
                sidebar: "tutorialSidebar"
              },
              {
                path: '/mas-basic/en/docs/temporal/overview',
                component: ComponentCreator('/mas-basic/en/docs/temporal/overview', '8ff'),
                exact: true,
                sidebar: "tutorialSidebar"
              }
            ]
          }
        ]
      }
    ]
  },
  {
    path: '/mas-basic/en/',
    component: ComponentCreator('/mas-basic/en/', '06d'),
    exact: true
  },
  {
    path: '*',
    component: ComponentCreator('*'),
  },
];
