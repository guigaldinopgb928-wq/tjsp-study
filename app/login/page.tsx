import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="login-page">
      <section className="login-aside" aria-label="Identidade do projeto">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <div className="brand-name">TJ-SP Study</div>
            <span className="brand-caption">mesa privada de estudos</span>
          </div>
        </div>
        <h2 className="login-headline">Estude com evidência.</h2>
        <p className="login-copy">
          Uma mesa de preparação pessoal para transformar questões validadas, revisões e tempo de estudo em próximos passos claros.
        </p>
      </section>
      <section className="login-form-area">
        <LoginForm />
      </section>
    </main>
  );
}
