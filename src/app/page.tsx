import { auth } from "@clerk/nextjs/server";

const Page = async () => {
    await auth.protect();
    return null;
};

export default Page;
