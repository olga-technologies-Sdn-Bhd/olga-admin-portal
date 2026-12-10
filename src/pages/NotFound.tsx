import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';

export function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" subtitle="Check the address or return to the portal to find the page you need." />
      <Link to="/" className="btn">Back to portal</Link>
    </>
  );
}
