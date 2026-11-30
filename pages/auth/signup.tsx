import SignUpForm from "@/@modules/auth/SignUpForm";
import AppHead from "@/@shared/components/AppHead";
import React from "react";

const SignUp = () => {
  return (
    <>
      <AppHead
        title="Create your account"
        description="Create your AI Examiner account. Upload your study materials and get practice tests and Easy Read pages made from them."
      />
      <SignUpForm />
    </>
  );
};

export default SignUp;
