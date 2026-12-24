import OperationsApp from "@/components/operations-app";

export default function Page() {
  return <>
    <div style={{background:"#102e37",color:"white",padding:"12px 5%",textAlign:"center"}}>
      Legacy demo · Simulated ERP orders　<a style={{textDecoration:"underline",color:"#81f2d3"}} href="/live.html">Open company workspace →</a>
    </div>
    <OperationsApp />
  </>;
}
