import { Global, Module } from '@nestjs/common';
import { BranchScopeService } from './branch-scope.service';
import { ResourceAccessService } from './resource-access.service';
import { FaceMatchService } from './face-match.service';
import { StudentAccessService } from './student-access.service';
import { RosterService } from './roster.service';
@Global()
@Module({
    providers: [BranchScopeService, ResourceAccessService, FaceMatchService, StudentAccessService, RosterService],
    exports: [BranchScopeService, ResourceAccessService, FaceMatchService, StudentAccessService, RosterService],
})
export class CommonModule {
}
