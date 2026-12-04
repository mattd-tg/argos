import { Helmet } from "react-helmet";
import { Navigate } from "react-router";

import { useAuth } from "@/containers/Auth";
import { Layout } from "@/containers/Layout";
import { Container } from "@/ui/Container";

export function Component() {
  const auth = useAuth();
  if (auth.status === "authenticated") {
    return <Navigate to="/" replace />;
  }
  return (
    <Layout>
      <Container>
        <Helmet>
          <title>Authentication</title>
        </Helmet>
        <p>Access is provided by Twingate.</p>
      </Container>
    </Layout>
  );
}
