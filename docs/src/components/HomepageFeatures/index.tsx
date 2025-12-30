import type {ReactNode} from 'react';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  Svg: React.ComponentType<React.ComponentProps<'svg'>>;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'FastAPI 기반 에이전트',
    Svg: require('@site/static/img/undraw_docusaurus_mountain.svg').default,
    description: (
      <>
        고성능 비동기 처리를 지원하는 FastAPI로 에이전트 서비스를 구축합니다.
        타입 안전성과 자동 API 문서화를 제공합니다.
      </>
    ),
  },
  {
    title: 'OpenTelemetry 관측성',
    Svg: require('@site/static/img/undraw_docusaurus_tree.svg').default,
    description: (
      <>
        분산 트레이싱, 메트릭, 로그를 통합하여 시스템 전체의
        관측성을 확보합니다. Jaeger, Prometheus와 연동됩니다.
      </>
    ),
  },
  {
    title: 'Temporal 워크플로우',
    Svg: require('@site/static/img/undraw_docusaurus_react.svg').default,
    description: (
      <>
        내결함성 있는 워크플로우 오케스트레이션으로 복잡한 에이전트 협업을
        안정적으로 관리합니다.
      </>
    ),
  },
];

function Feature({title, Svg, description}: FeatureItem) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center">
        <Svg className={styles.featureSvg} role="img" />
      </div>
      <div className="text--center padding-horiz--md">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
