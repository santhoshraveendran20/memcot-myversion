import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import toast, { Toaster, useToasterStore } from "react-hot-toast";
import router from "./router";

const MAX_VISIBLE_TOASTS = 3;

function App() {
  const { toasts } = useToasterStore();

  useEffect(() => {
    toasts
      .filter((t) => t.visible)
      .filter((_, index) => index >= MAX_VISIBLE_TOASTS)
      .forEach((t) => toast.dismiss(t.id));
  }, [toasts]);

  return (
    <>

      <Toaster
        position="top-right"
        reverseOrder
        gutter={10}
        containerStyle={{ top: 76, right: 16 }}
      />
      <RouterProvider router={router} />
    </>
  );
}

export default App;
