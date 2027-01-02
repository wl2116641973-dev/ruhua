// A binary heap keeps the open set small on long approaches from the outskirts.
export class RouteFrontier<Node extends { f:number }> {
  nodes:Node[]=[];
  push(node:Node) {
    let i=this.nodes.length;
    while(i>0) {
      const parent=(i-1)>>1;
      if(this.nodes[parent].f<=node.f) break;
      this.nodes[i]=this.nodes[parent];
      i=parent;
    }
    this.nodes[i]=node;
  }
  pop() {
    const first=this.nodes[0],last=this.nodes.pop()!;
    if(this.nodes.length) {
      let i=0;
      while(i*2+1<this.nodes.length) {
        let child=i*2+1;
        if(this.nodes[child+1]?.f<this.nodes[child].f) child++;
        if(last.f<=this.nodes[child].f) break;
        this.nodes[i]=this.nodes[child];
        i=child;
      }
      this.nodes[i]=last;
    }
    return first;
  }
}
