import { PageFade } from '@/components/motion';

// A template re-mounts on every navigation, so each dashboard tab fades in.
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <PageFade>{children}</PageFade>;
}
