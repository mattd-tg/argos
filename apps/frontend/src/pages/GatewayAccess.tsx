import { Helmet } from "react-helmet";
import { Navigate } from "react-router";

import { useAuth } from "@/containers/Auth";
import { BrandShield } from "@/ui/BrandShield";
import { Container } from "@/ui/Container";

/** What the sign-in pages show when Twingate Gateway owns identity. */
export function GatewayAccess() {
  const auth = useAuth();
  if (auth.status === "authenticated") {
    return <Navigate to="/" replace />;
  }
  return (
    <Container className="mt-12 flex max-w-sm flex-col items-center justify-center px-4">
      <Helmet>
        <title>Login</title>
      </Helmet>
      <BrandShield className="mb-6 w-28" />
      <h1 className="mb-10 text-3xl font-semibold">Login to Argos</h1>
      <p>Access is provided by Twingate.</p>
    </Container>
  );
}

export { GatewayAccess as Component };
