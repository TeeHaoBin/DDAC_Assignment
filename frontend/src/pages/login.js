export default function Login() {
  const loginUrl = "http://localhost:3001/login";

  return (
    <div>
      <a href={loginUrl}>Login with Cognito</a>
    </div>
  );
}
