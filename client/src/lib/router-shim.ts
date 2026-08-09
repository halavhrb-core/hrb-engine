// Shim for react-router-dom -> wouter migration
import { useLocation as useWouterLocation, useRoute } from 'wouter';

export function useNavigate() {
  const [, setLocation] = useWouterLocation();
  return (path: string) => setLocation(path);
}

export function useLocation() {
  const [location] = useWouterLocation();
  return { pathname: location };
}

export { Link } from 'wouter';
